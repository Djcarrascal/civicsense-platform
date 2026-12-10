export const BASES_MAPA = {
  calles: {
    nombre: 'Calles',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19,
    atribucion: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  satelite: {
    nombre: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 19,
    atribucion: '<a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9">Imágenes © Esri y colaboradores</a>',
  },
  relieve: {
    nombre: 'Relieve',
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 16,
    atribucion: '<a href="https://doc.arcgis.com/en/data-appliance/latest/imagery-elevation/world-hillshade.htm">Relieve © Esri</a>',
  },
} as const;

export type BaseMapa = keyof typeof BASES_MAPA;
export const BASES = Object.keys(BASES_MAPA) as BaseMapa[];
