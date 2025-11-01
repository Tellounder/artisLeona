export type Audience = "all" | "registered" | "guest";

export type Combo = {
  id: string;
  slug: string;
  name: string;
  description?: string;
  price: number;
  basePrice?: number;
  originalPrice?: number;
  hasSide: boolean;
  sideOptions?: string[];
  debonable?: boolean;
  image?: string;
  badgeLabel?: string;
  highlight?: boolean;
  isLocked?: boolean;
  isShareable?: boolean;
  sortOrder?: number;
  audience?: Audience;
};

export type Extra = {
  id: string;
  slug: string;
  label: string;
  price: number;
  image?: string;
  sortOrder?: number;
  audience?: Audience;
};

export const COMBOS: Combo[] = [
  {
    id: "combo-1",
    slug: "combo-1",
    name: "Combo 1",
    description: "1 Pollo  + Guarnición + 2 postrecitos de la casa",
    price: 26000,
    basePrice: 26000,
    originalPrice: 32000,
    hasSide: true,
    sideOptions: [
      "Ensalada mixta",
      "Papa al horno",
      "Papa,calabaza y batata",
    ],
    image: "/media/combo1.png",
    badgeLabel: "Favorito",
    audience: "all",
    sortOrder: 10,
  },
  {
    id: "combo-2",
    slug: "combo-2",
    name: "Combo 2",
    description: "2 Pollos  + Guarnición + 4 postrecitos de la casa",
    price: 38000,
    basePrice: 38000,
    originalPrice: 52000,
    hasSide: true,
    sideOptions: [
      "Ensalada mixta",
      "Papa al horno",
      "Papa,calabaza y batata",
    ],
    image: "/media/combo2.png",
    isLocked: true,
    highlight: true,
    audience: "registered",
    sortOrder: 20,
  },
  {
    id: "combo-menor",
    slug: "menu-infantil",
    name: "Menú Infantil",
    description: "Hamburguesa con queso y papas fritas",
    price: 5000,
    basePrice: 5000,
    hasSide: false,
    image: "/media/comboinfantil.png",
    audience: "all",
    sortOrder: 30,
  },
];

export const SIDES = [
  "Ensalada de lechuga, tomate y zanahoria",
  "Papa al horno",
  "Papa con calabaza y batata",
];

export const EXTRAS: Extra[] = [
  { id: "extra-presa", slug: "presa-extra", label: "Presa de pollo extra", price: 6500, image: "/media/presa.png", audience: "all", sortOrder: 10 },
  { id: "extra-postre", slug: "postrecito-extra", label: "Postrecito de la casa extra", price: 2000, image: "/media/gelatina.png", audience: "all", sortOrder: 20 },
  { id: "extra-deshuesado", slug: "deshuesado", label: "Servicio de deshuesado", price: 3500, image: "/media/deshuesado.png", audience: "all", sortOrder: 30 },
];

export const WHATSAPP_NUMBER = '+5491135570199'

export const INDIVIDUALES: Combo[] = [
  {
    id: "individual-luzbela",
    slug: "luzbela",
    name: "Luzbela",
    description: "Juego pata y muslo + guarnicion + postre",
    price: 15000,
    basePrice: 15000,
    hasSide: false,
    image: "/media/pataymuslo.png",
    audience: "all",
    sortOrder: 10,
  },
  {
    id: "individual-redonditos",
    slug: "redonditos",
    name: "Redonditos",
    description: "Buñuelos de acelga extremos! con postrecito incluido",
    price: 10000,
    basePrice: 10000,
    hasSide: false,
    image: "/media/buñuelos.png",
    audience: "all",
    sortOrder: 20,
  },
  {
    id: "individual-tres-pinchos",
    slug: "tres-pinchos",
    name: "TRES PINCHOS",
    description: "Crochet de pollo supremaciacos",
    price: 12000,
    basePrice: 12000,
    hasSide: false,
    image: "/media/pinchos.png",
    audience: "all",
    sortOrder: 30,
  },
];

export function isExtra(product: Combo | Extra): product is Extra {
  return (product as Extra).label !== undefined;
}
