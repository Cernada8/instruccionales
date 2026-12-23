import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Laboratorio",
    short_name: "Laboratorio",
    description: "Tus instruccionales de jiu-jitsu en esquemas.",
    lang: "es",
    start_url: "/",
    display: "standalone",
    background_color: "#020c10",
    theme_color: "#020c10",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Repasar hoy", url: "/repaso" }],
  };
}
