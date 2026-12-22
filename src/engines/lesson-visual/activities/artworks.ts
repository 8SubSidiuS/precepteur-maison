// The two paintings come from the National Gallery of Art (public domain).
// NGA Open Data: objects 43624 and 52450, published_images.openaccess = 1.
export const artworks = {
  railway: { title: 'Le Chemin de fer', artist: 'Édouard Manet', year: 1873, object: 43624 },
  childhood: { title: 'Le Voyage de la vie : L’Enfance', artist: 'Thomas Cole', year: 1842, object: 52450 },
  beech: { title: 'Feuille de hêtre à grandes feuilles', artist: 'Rob Duval', year: 2013 },
  magnolia: { title: 'Feuille de magnolia de Virginie', artist: 'Alex Abair', year: 2024 },
} as const;

export const photoCredits = {
  beech: { source: 'https://commons.wikimedia.org/wiki/File:Fagus_grandifolia_leaf.jpg', license: 'CC BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' },
  magnolia: { source: 'https://commons.wikimedia.org/wiki/File:Magnolia_virginiana_364313748.jpg', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
} as const;
export const artworkPath = (key: keyof typeof artworks) => '/illustrations/oeuvres/' + key + '.webp';
