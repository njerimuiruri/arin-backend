import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { NewslettersService } from './newsletters/newsletters.service';
import { CloudinaryService } from './common/services/cloudinary.service';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

// Adds "ARIN Year in Review 2026", the annual newsletter, to Press > Newsletters. Idempotent: skips if the title exists.
//
//   npx ts-node src/seed-year-in-review-2026.ts           # dry run
//   npx ts-node src/seed-year-in-review-2026.ts --apply   # uploads the cover and creates the newsletter
//
// The PDF is 19 MB, which is over Cloudinary's raw upload limit, so the newsletter links to
// the copy the website serves from public/documents. Deploy the website before running --apply.

const DIR = path.join(process.cwd(), 'scripts', 'year-in-review-2026');
const IMAGE = 'year-in-review-2026-cover.jpg';
const PDF_URL = 'https://arin-africa.org/documents/ARIN-Year-In-Review-2026-Newsletter.pdf';
const TITLE = 'ARIN Year in Review 2026 Newsletter';

const DESCRIPTION = [
  '<p><strong>From evidence to action: a year of African-led impact.</strong> Across communities, research programmes, publishing platforms, policy spaces and conferences, ARIN worked in 2026 to connect African knowledge with the people and institutions able to use it.</p>',
  '<h2>Three milestones anchor the year</h2>',
  '<ul>',
  '<li><strong>ARIN Press:</strong> the launch of <em>Reclaiming Knowledge: Decolonial Methodologies from the Global South</em>, the first ARIN Press title, at SB64 in Bonn.</li>',
  "<li><strong>3rd Annual Africa Climate Finance Conference:</strong> Kampala, 1–2 September 2026, with ARIN as a key partner and the release of Africa's Climate Finance Outlook 2026.</li>",
  '<li><strong>Two institutional MoUs:</strong> with Niko Green and the Lake Region Economic Bloc (LREB).</li>',
  '</ul>',
  '<h2>2026 at a glance</h2>',
  '<ul>',
  '<li>400+ researchers in the ARIN Fellowship across 38 countries</li>',
  '<li>6 COP31 side events in Antalya, Türkiye</li>',
  '<li>100 AI for Climate Resilience fellows shortlisted</li>',
  '<li>225+ BioCAM4 mini-grant applications and 10 mini-grants awarded (BioCAM4 and LEEPS Phase II)</li>',
  '<li>42 Friday Review webinars and 9 CAPCHA Spotlight webinars</li>',
  '<li>15+ JUCAN blogs and 4 digital platforms</li>',
  '</ul>',
  "<p>This annual newsletter is organised around the four pathways of ARIN's Strategic Plan 2026–2030: Evidence Generation; Evidence Synthesis and Packaging; Evidence Uptake for Policy and Practice; and Monitoring, Feedback and Institutional Learning. It closes with a look ahead to 2027 and the road to COP32 in Addis Ababa.</p>",
  '<p><em>Editorial team: Maria Nailantei, Florence Onyango. Design and layout: George Masila.</em></p>',
].join('');

async function bootstrap() {
  const apply = process.argv.includes('--apply');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const newsletters = app.get(NewslettersService, { strict: false });
  const cloudinary = app.get(CloudinaryService, { strict: false });

  const existing: any[] = await newsletters.findAll();
  if (existing.some((r) => r.title === TITLE)) {
    console.log(`SKIP (already exists): ${TITLE}`);
    await app.close();
    return;
  }

  const image = apply
    ? await cloudinary.uploadImage(fs.readFileSync(path.join(DIR, IMAGE)), IMAGE)
    : `(upload ${IMAGE})`;
  const doc = {
    title: TITLE,
    description: DESCRIPTION,
    image,
    authors: ['Maria Nailantei', 'Florence Onyango'],
    datePosted: new Date('2026-12-18'),
    year: 2026,
    availableResources: [PDF_URL],
  };
  if (apply) {
    const created: any = await newsletters.create(doc);
    console.log(`CREATED: ${TITLE} (${created._id})`);
  } else {
    console.log(`WOULD CREATE: ${TITLE}`, { ...doc, description: `${doc.description.length} chars` });
  }
  await app.close();
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
