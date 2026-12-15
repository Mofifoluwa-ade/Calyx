import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: 'https://calyx-inky.vercel.app/', changeFrequency: 'weekly', priority: 1 },
    { url: 'https://calyx-inky.vercel.app/brand', changeFrequency: 'monthly', priority: 0.6 },
    { url: 'https://calyx-inky.vercel.app/docs', changeFrequency: 'monthly', priority: 0.7 },
  ];
}
