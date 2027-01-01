import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: 'https://usecalyx.xyz/', changeFrequency: 'weekly', priority: 1 },
    { url: 'https://usecalyx.xyz/brand', changeFrequency: 'monthly', priority: 0.6 },
    { url: 'https://usecalyx.xyz/docs', changeFrequency: 'monthly', priority: 0.7 },
    { url: 'https://usecalyx.xyz/whitepaper', changeFrequency: 'monthly', priority: 0.7 },
  ];
}
