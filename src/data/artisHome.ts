import logoArt from "assets/logoartisleona.png";

export type HeroSlide = {
  id: number;
  title: string;
  subtitle: string;
  image: string;
  logo?: string;
  navLinkTone?: "default" | "white" | "_03";
};

export type GalleryItem = {
  title: string;
  tag: string;
  image: string;
  srcSet?: string;
  sizes?: string;
};

export const heroSlides: HeroSlide[] = [
  {
    id: 1,
    title: "Illustration & Tattoo Art",
    subtitle: "Bold lines, layered color, and a gallery-ready hero.",
    image:
      "https://scontent.cdninstagram.com/v/t51.82787-15/575609898_18199233448318572_5392028822685628918_n.jpg?stp=dst-jpg_e35_tt6&_nc_cat=100&ig_cache_key=Mzc1ODgxMTUxODkyMjkzODE1NQ%3D%3D.3-ccb1-7&ccb=1-7&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6InhwaWRzLjE0NDB4MTcxNS5zZHIuQzMifQ%3D%3D&_nc_ohc=61XaDgYpLjQQ7kNvwGoCup1&_nc_oc=Adnb-cKes-HMt9Y83P-nMqDtMhRs6Sr41i_DpaSW9CMUXKrqptK_pNmj-yJakcvJSWBr2RZESKjNsdEZc281-Mzr&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent.cdninstagram.com&_nc_gid=0cerNfYyy3EL3C8HqgRvYA&oh=00_AfgF44LwFPRhMFhEjCOVgHzW0Gftob01CzcUpzb4fz15oQ&oe=691FAD50",
    logo: logoArt,
    navLinkTone: "default",
  },
  {
    id: 2,
    title: "Murals & Large Pieces",
    subtitle: "Immersive walls, high-contrast palettes, depth through light.",
    image:
      "https://scontent.cdninstagram.com/v/t51.75761-15/504873291_18184168753318572_6487390162394955475_n.jpg?stp=dst-jpg_e35_tt6&_nc_cat=110&ig_cache_key=MzY1MTQzOTI0MDUxNDQ5OTA3Mw%3D%3D.3-ccb1-7&ccb=1-7&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6InhwaWRzLjE0NDB4MTc5Mi5zZHIuQzMifQ%3D%3D&_nc_ohc=TTndh6ogRW8Q7kNvwG38KTt&_nc_oc=AdlZ2JIvaZ_Jgae4Tb0ApyNME-t7wkhZxlOogsnliqXXeHnZlBkab480kNeaZD9WXN39nBOBSG2vktClZXtsIUGG&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent.cdninstagram.com&_nc_gid=MXw23p2_nWGV7UXVq_vGpQ&oh=00_AfghiLYHPVTrdcdC0j1KtGcJsRhqfbCFKZbX9AVwCwLP-A&oe=691F9401",
    logo: logoArt,
    navLinkTone: "white",
  },
  {
    id: 3,
    title: "Stories & Process",
    subtitle: "From sketch to ink — layered compositions with motion hints.",
    image: "https://images.unsplash.com/photo-1545239351-10a06a7608a0?auto=format&fit=crop&w=1800&q=80",
    logo: logoArt,
    navLinkTone: "_03",
  },
];

export const navLinks = [
  { href: "/#hero", label: "Ilustración" },
  { href: "/#murals", label: "Murales" },
  { href: "/#ceramics", label: "Cerámica" },
  { href: "/#about", label: "Sobre mí" },
  { href: "https://shop.byalicelee.com", label: "Tienda", external: true },
  { href: "/#contacto", label: "Contacto" },
];

export const introCopy = `Hi, I'm Alice! I'm an illustrator, muralist, ceramicist, and maker of delightful things.`;

export const galleryItems: GalleryItem[] = [
  {
    title: "Melon Soda",
    tag: "Ilustración, comisión privada",
    image:
      "https://cdn.prod.website-files.com/5bc8ec0a2f93635b4cb3d3cb/68d0f02a5da08820b2260f4d_1melon.webp",
    srcSet: [
      "https://cdn.prod.website-files.com/5bc8ec0a2f93635b4cb3d3cb/68d0f02a5da08820b2260f4d_1melon-p-500.webp 500w",
      "https://cdn.prod.website-files.com/5bc8ec0a2f93635b4cb3d3cb/68d0f02a5da08820b2260f4d_1melon-p-800.webp 800w",
      "https://cdn.prod.website-files.com/5bc8ec0a2f93635b4cb3d3cb/68d0f02a5da08820b2260f4d_1melon-p-1080.webp 1080w",
      "https://cdn.prod.website-files.com/5bc8ec0a2f93635b4cb3d3cb/68d0f02a5da08820b2260f4d_1melon.webp 1228w",
    ].join(", "),
    sizes: "(max-width: 767px) 96vw, (max-width: 991px) 31vw, 32vw",
  },
];
