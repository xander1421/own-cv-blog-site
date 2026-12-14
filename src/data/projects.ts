import { getProjectsContent } from '../i18n/content/projects';
import type { Lang } from '../i18n/ui';

export function getProjects(lang: Lang) {
  const c = getProjectsContent(lang);
  return [
    {
      title: "Chatter",
      description: c.indexProject1Description,
      tech: ["Go", "Rust", "Slint", "Signal Protocol", "LiveKit"],
      live: "/projects/chatter",
      liveLabel: c.indexProject1LiveLabel,
      icon: "blackhole"
    },
    {
      title: "Hindsight RS",
      description: c.hindsightDescription,
      tech: ["Rust", "PostgreSQL", "pgvector"],
      github: "https://github.com/xander1421/hindsight-rs",
      live: "https://github.com/xander1421/hindsight-rs#run-locally",
      liveLabel: c.setupGuide,
      icon: "memory"
    },
    {
      title: "Kayber",
      description: c.kayberDescription,
      tech: ["Rust", "WebAssembly", "WebGL2"],
      github: "https://github.com/xander1421/kayber",
      live: "https://www.alexpruteanu.cloud/kayber/",
      liveLabel: c.playKayber,
      live2: "https://github.com/xander1421/kayber/releases/latest",
      live2Label: c.downloadKayber,
      icon: "keyboard"
    },
    {
      title: "Brick 9999-in-1",
      description: c.brickDescription,
      tech: ["Rust", "WebAssembly", "WebGL2", "Sculta 3D", "HTTP/3"],
      live: "/classic",
      liveLabel: c.playClassic,
      live2: "/tetris",
      live2Label: c.playTetris100k,
      icon: "brick"
    },
    {
      title: "Spotify Tray for Wayland",
      description: c.indexProject2Description,
      tech: ["Go", "D-Bus", "MPRIS", "Wayland", "Hyprland"],
      github: "https://github.com/xander1421/spotify-tray-wayland",
      live: "https://aur.archlinux.org/packages/spotify-tray-wayland-bin",
      liveLabel: c.indexProject2LiveLabel,
      stats: [{ n: "830+", label: c.indexStatReleaseDownloads }],
      icon: "spotify"
    },
    {
      title: "YouTube Tab-Fullscreen",
      description: c.indexProject3Description,
      tech: ["TypeScript", "Browser Extension", "Chrome", "Firefox"],
      github: "https://github.com/xander1421/yt-fs",
      live: "https://chromewebstore.google.com/detail/youtube-tab-fullscreen/bnbdnciheeakalkoppaiilolfgoojibj",
      liveLabel: c.indexProject3LiveLabel,
      live2: "https://addons.mozilla.org/en-US/firefox/addon/youtube-tab-fullscreen/",
      live2Label: c.indexProject3Live2Label,
      stats: [
        { n: "~125", label: c.indexStatWeeklyChrome },
        { n: "~35", label: c.indexStatDailyFirefox },
        { n: "5★", label: c.indexStatFirefoxRating },
      ],
      icon: "youtube"
    }
  ];
}
