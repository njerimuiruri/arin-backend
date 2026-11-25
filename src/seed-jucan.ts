import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ResearchProjectsService } from './research-projects/research-projects.service';
import { NewsBriefService } from './news-briefs/news-brief.service';
import { CloudinaryService } from './common/services/cloudinary.service';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

// Restructures the JUCAN research project, replaces its logo and publishes the
// JUCAN blog series as news briefs linked to the project. Idempotent: briefs
// whose title already exists are updated in place. The project document is
// backed up to scripts/jucan/backup-*.json before it is changed.
//
//   npx ts-node src/seed-jucan.ts           # dry run, writes nothing
//   npx ts-node src/seed-jucan.ts --apply   # uploads files and writes

type Brief = {
  slug: string;
  title: string;
  authors: string[];
  description: string; // HTML; images as {{asset:file}}
  cover?: string;
  pdf?: string;
};

const DIR = path.join(process.cwd(), 'scripts', 'jucan');
const ASSETS = path.join(DIR, 'assets');
const DATE_POSTED = '2026-11-25';

// The JUCAN logo on a 16:10 canvas, used for the project and for briefs without a picture.
const DEFAULT_COVER = 'jucan-logo-cover.jpg';

async function bootstrap() {
  const apply = process.argv.includes('--apply');
  const briefs: Brief[] = JSON.parse(fs.readFileSync(path.join(DIR, 'briefs.json'), 'utf8'));
  const patch = JSON.parse(fs.readFileSync(path.join(DIR, 'project.json'), 'utf8'));

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const projects = app.get(ResearchProjectsService);
  const news = app.get(NewsBriefService, { strict: false });
  const cloudinary = app.get(CloudinaryService, { strict: false });

  const project: any = (await projects.findAll()).find((p) => /^JUCAN\b/i.test(p.title || ''));
  if (!project) throw new Error('JUCAN project not found');
  const projectId = project._id.toString();

  const uploaded = new Map<string, string>();
  const upload = async (file: string): Promise<string> => {
    const full = path.join(ASSETS, file);
    if (!fs.existsSync(full)) throw new Error(`Missing asset ${file}`);
    if (!apply) return `(upload ${file})`;
    if (!uploaded.has(file)) {
      const buf = fs.readFileSync(full);
      const url = file.endsWith('.pdf')
        ? await cloudinary.uploadPdf(buf, file)
        : await cloudinary.uploadImage(buf, file);
      uploaded.set(file, url);
      console.log(`  uploaded ${file}`);
    }
    return uploaded.get(file)!;
  };

  // — Project —
  if (apply) {
    const backup = path.join(DIR, `backup-project-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify(project, null, 2));
    console.log(`Backup: ${backup}`);
  }
  const coverImage = await upload(DEFAULT_COVER);
  const projectPatch = { ...patch, coverImage };
  if (apply) await projects.update(projectId, projectPatch);
  console.log(`${apply ? 'UPDATED' : 'WOULD UPDATE'} project ${projectId} [${Object.keys(projectPatch).join(', ')}]`);

  // — News briefs —
  const normalise = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const existing = new Map((await news.findAll()).map((b: any) => [normalise(b.title || ''), b]));

  // Newest-created lists first, so create in reverse to show briefs.json order.
  for (const b of [...briefs].reverse()) {
    let description = b.description;
    for (const [token, file] of description.matchAll(/\{\{asset:([^}]+)\}\}/g)) {
      description = description.replace(token, await upload(file));
    }
    const doc = {
      title: b.title,
      authors: b.authors,
      description,
      coverImage: await upload(b.cover || DEFAULT_COVER),
      availableResources: b.pdf ? [await upload(b.pdf)] : [],
      category: 'JUCAN',
      researchProject: projectId,
    };
    const found: any = existing.get(normalise(b.title));
    if (apply) {
      if (found) await news.update(found._id.toString(), doc);
      else await news.create({ ...doc, datePosted: new Date(DATE_POSTED), year: 2026 });
    }
    const verb = found ? 'UPDATE' : 'CREATE';
    console.log(`${apply ? verb + 'D' : 'WOULD ' + verb}: ${b.title}`);
  }

  console.log(apply ? '\nDone.' : '\nDry run only. Re-run with --apply to write.');
  await app.close();
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
