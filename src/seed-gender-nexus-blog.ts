import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { BlogsService } from './blogs/blogs.service';
import { CloudinaryService } from './common/services/cloudinary.service';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

// Publishes "The Health, Gender and Climate Nexus in Africa" webinar outcome
// document as an ARIN Press blog. Idempotent: skips if the title exists.
//
//   npx ts-node src/seed-gender-nexus-blog.ts           # dry run
//   npx ts-node src/seed-gender-nexus-blog.ts --apply   # uploads files and creates the blog

const DIR = path.join(process.cwd(), 'scripts', 'gender-nexus');
const IMAGE = 'health-gender-climate-nexus-card.jpg';
const PDF = 'Health-Gender-Climate-Nexus-Webinar-Outcome-Document.pdf';

async function bootstrap() {
  const apply = process.argv.includes('--apply');
  const blog = JSON.parse(fs.readFileSync(path.join(DIR, 'blog.json'), 'utf8'));
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const blogs = app.get(BlogsService, { strict: false });
  const cloudinary = app.get(CloudinaryService, { strict: false });

  const existing: any[] = await blogs.findAll();
  if (existing.some((b) => b.title === blog.title)) {
    console.log(`SKIP (already exists): ${blog.title}`);
    await app.close();
    return;
  }

  const read = (f: string) => fs.readFileSync(path.join(DIR, f));
  const image = apply ? await cloudinary.uploadImage(read(IMAGE), IMAGE) : `(upload ${IMAGE})`;
  const pdf = apply ? await cloudinary.uploadPdf(read(PDF), PDF) : `(upload ${PDF})`;
  const doc = {
    title: blog.title,
    description: blog.description,
    authors: blog.authors,
    image,
    category: 'Climate and Health',
    date: new Date('2026-11-26'),
    availableResources: [pdf],
    projectTeam: [],
  };
  if (apply) {
    const created: any = await blogs.create(doc);
    console.log(`CREATED: ${blog.title} (${created._id})`);
  } else {
    console.log(`WOULD CREATE: ${blog.title}`, { ...doc, description: `${doc.description.length} chars` });
  }
  await app.close();
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
