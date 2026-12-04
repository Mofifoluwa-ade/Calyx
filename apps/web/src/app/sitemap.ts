import type { MetadataRoute } from 'next';

const baseUrl = 'https://calyx-inky.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: baseUrl, changeFrequency: 'weekly', priority: 1 },
    { url: `${baseUrl}/dashboard`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/jobs`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${baseUrl}/explore`, changeFrequency: 'weekly', priority: 0.6 },
  ];
}
