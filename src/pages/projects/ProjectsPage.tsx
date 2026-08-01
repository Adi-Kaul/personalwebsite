import { CSSProperties, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { projects, Project } from "../../data/projects";
import LandingBackLink from "../../components/LandingBackLink";

/* ============================================================
   Projects — archive-wall design.
   Index screen: a fine-pixel purple mosaic, a full-viewport wall
   of dimmed screenshots curved like the inside of a lens-shaped
   room, and a typographic record index. Hovering a record lights
   that project's shots up across the whole wall.
   Case study: same backdrop, an info panel and a photo slider
   (three iPhone frames per page for phone projects).
   ============================================================ */

/** Every project contributes at least this many wall tiles, cycling
 * through its images if it has fewer, so a hover lights up shots all
 * over the field. Lower this as real projects are added to keep the
 * total density roughly constant. */
const WALL_TILES_PER_PROJECT = 16;

interface WallTile {
  id: number;
  src: string;
  slug: string;
  style: CSSProperties;
}

/** Fine-pixel mosaic: value noise (coarse random lattice, bilinear
 * interp) + per-pixel jitter, quantized onto a purple ramp. ~4px cells
 * so it reads as fine pixels rather than film grain. */
function paintPixels(canvas: HTMLCanvasElement) {
  const CELL = 4;
  const RAMP = [
    [8, 3, 17], [11, 4, 22], [13, 5, 26], [16, 7, 31],
    [19, 9, 37], [23, 11, 45], [28, 14, 55], [36, 19, 70],
    [46, 26, 88]
  ];
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const cols = Math.ceil(window.innerWidth / CELL);
  const rows = Math.ceil(window.innerHeight / CELL);
  canvas.width = cols;
  canvas.height = rows;

  // coarse noise lattice for gentle light/dark patches
  const GRIDX = 9;
  const GRIDY = Math.max(2, Math.round((GRIDX * rows) / cols));
  const gw = GRIDX + 2;
  const gh = GRIDY + 2;
  const lattice = Array.from({ length: gw * gh }, () => Math.random());
  const val = (gx: number, gy: number) =>
    lattice[Math.min(gh - 1, gy) * gw + Math.min(gw - 1, gx)];

  const img = ctx.createImageData(cols, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const fx = (x / cols) * GRIDX;
      const fy = (y / rows) * GRIDY;
      const gx = Math.floor(fx);
      const gy = Math.floor(fy);
      const tx = fx - gx;
      const ty = fy - gy;
      // bilinear interp of the lattice = smooth patches
      const smooth =
        val(gx, gy) * (1 - tx) * (1 - ty) +
        val(gx + 1, gy) * tx * (1 - ty) +
        val(gx, gy + 1) * (1 - tx) * ty +
        val(gx + 1, gy + 1) * tx * ty;
      // fine per-pixel jitter is what makes it pixely
      const n = smooth * 0.62 + Math.random() * 0.38;
      // bias dark, but gently — light cells show up as scattered spots
      const idx = Math.min(RAMP.length - 1, Math.floor(Math.pow(n, 1.5) * RAMP.length));
      const [r, g, b] = RAMP[idx];
      const o = (y * cols + x) * 4;
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** The wall: every project's shots dealt round-robin onto a brickwork
 * grid that tiles the viewport inside a safe inset. Each tile is sized
 * to fit entirely within its own cell (aspect-ratio aware) and jittered
 * only within the leftover slack — disjoint cells mean photos can never
 * overlap or be clipped by the screen edges. Tiles near the left/right
 * edges yaw toward the center for the lens-room curvature. */
function buildWallTiles(): WallTile[] {
  const queues = projects.map((p) => {
    const imgs = p.images ?? [];
    if (imgs.length === 0) return [];
    const count = Math.max(WALL_TILES_PER_PROJECT, imgs.length);
    return Array.from({ length: count }, (_, i) => ({
      src: imgs[i % imgs.length],
      slug: p.slug,
      phone: p.media === "phone"
    }));
  });
  // deal round-robin: A B C D A B C D ... so a project's tiles are
  // spaced a full cycle apart everywhere in the grid
  const deck: Array<{ src: string; slug: string; phone: boolean }> = [];
  for (let dealt = true; dealt; ) {
    dealt = false;
    for (const q of queues) {
      const it = q.shift();
      if (it) {
        deck.push(it);
        dealt = true;
      }
    }
  }
  if (deck.length === 0) return [];

  const N = deck.length;
  const aspect = window.innerWidth / window.innerHeight;
  // Inset from the viewport edges so no tile is ever clipped. PADY covers
  // the worst vertical case: a tile flush to its cell top, breathing
  // upward, enlarged by the edge curvature and the hover lift at once.
  const PADX = 2.5;
  const PADY = 3.2;
  const effW = 100 - 2 * PADX;
  const effH = 100 - 2 * PADY;

  // Fix the row count first, then spread ALL N tiles across those rows so
  // every course is full — no orphan near-empty last row (which used to
  // strand a single tile in the bottom-left corner and squash the rest of
  // the field upward). Widths differing by one between neighboring rows
  // keeps the brickwork stagger.
  const rows = Math.max(2, Math.round(Math.sqrt(N / aspect)));
  const base = Math.floor(N / rows);
  let rem = N - base * rows;
  const rowSpec: number[] = [];
  for (let r = 0; r < rows; r++) {
    const extra = rem > 0 && (r % 2 === 0 || rem >= rows - r) ? 1 : 0;
    rowSpec.push(base + extra);
    rem -= extra;
  }
  const cellH = effH / rows;

  const FILL = 0.86; // reserves a visual gutter inside each cell
  const vw2vh = window.innerWidth / window.innerHeight;
  const tiles: WallTile[] = [];
  let i = 0;
  rowSpec.forEach((rowCols, r) => {
    const cellW = effW / rowCols;
    for (let c = 0; c < rowCols && i < N; c++, i++) {
      const it = deck[i];
      const cellX = PADX + c * cellW;
      const cellY = PADY + r * cellH;

      const ar = it.phone ? 2.16 : 0.64; // height/width of the artwork
      const wMax = Math.min(cellW * FILL, (cellH * FILL) / (vw2vh * ar));
      const w = wMax * (0.82 + Math.random() * 0.18);
      const h = w * vw2vh * ar;
      const x = cellX + Math.random() * (cellW - w);
      const y = cellY + Math.random() * (cellH - h);

      // Lens-room curvature: flat through the middle, tiles progressively
      // yaw toward the center and ease closer near the left/right edges.
      const t = Math.max(-1, Math.min(1, (x + w / 2 - 50) / 50));
      const ry = -(t * Math.abs(t)) * 28;
      const tz = Math.pow(Math.abs(t), 3) * 87;

      tiles.push({
        id: i,
        src: it.src,
        slug: it.slug,
        style: {
          "--x": `${x}vw`,
          "--y": `${y}vh`,
          "--w": `${w}vw`,
          "--ry": `${ry.toFixed(2)}deg`,
          "--tz": `${tz.toFixed(1)}px`,
          "--dur": `${9 + (i % 5) * 2.4}s`
        } as CSSProperties
      });
    }
  });
  return tiles;
}

export default function ProjectsPage() {
  const reducedMotion = useReducedMotion();
  const pixelsRef = useRef<HTMLCanvasElement | null>(null);
  const [tiles, setTiles] = useState<WallTile[]>([]);
  const [focusSlug, setFocusSlug] = useState<string | null>(null);
  // Hover effects stay disarmed until the mouse actually moves, so a cursor
  // that happens to be parked over a row when the page opens (e.g. right
  // where the "Projects" button was clicked) doesn't preselect anything.
  const [armed, setArmed] = useState(false);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [sliderPage, setSliderPage] = useState(0);

  const openProject = projects.find((p) => p.slug === openSlug) ?? null;

  useEffect(() => {
    document.body.dataset.slide = "1";
  }, []);

  useEffect(() => {
    function arm() {
      setArmed(true);
    }
    window.addEventListener("mousemove", arm, { once: true });
    return () => window.removeEventListener("mousemove", arm);
  }, []);

  // Backdrop + wall are derived from the real viewport; rebuild on resize
  // so cell shapes, tile sizes, and curvature stay correct on any monitor.
  useEffect(() => {
    function build() {
      if (pixelsRef.current) paintPixels(pixelsRef.current);
      setTiles(buildWallTiles());
    }
    build();
    let timer: number;
    function onResize() {
      window.clearTimeout(timer);
      timer = window.setTimeout(build, 180);
    }
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    setSliderPage(0);
  }, [openSlug]);

  // Study keyboard: Esc closes, arrows page the slider.
  useEffect(() => {
    if (!openProject) return;
    const isPhone = openProject.media === "phone";
    const per = isPhone ? 3 : 1;
    const pageCount = Math.max(1, Math.ceil((openProject.images?.length ?? 0) / per));

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenSlug(null);
      if (event.key === "ArrowLeft") setSliderPage((p) => (p - 1 + pageCount) % pageCount);
      if (event.key === "ArrowRight") setSliderPage((p) => (p + 1) % pageCount);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [openProject]);

  const isPhoneStudy = openProject?.media === "phone";
  const perPage = isPhoneStudy ? 3 : 1;
  const studyImages = openProject?.images ?? [];
  const pageCount = Math.max(1, Math.ceil(studyImages.length / perPage));
  const sliderPages = Array.from({ length: pageCount }, (_, pg) =>
    studyImages.slice(pg * perPage, pg * perPage + perPage)
  );

  return (
    <motion.main
      animate={{ opacity: 1 }}
      className={`subpage subpage--projects${openProject ? " pj--open" : ""}${armed ? " pj--armed" : ""}`}
      data-focus={focusSlug ?? undefined}
      exit={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
      initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
    >
      <canvas className="pj-pixels" ref={pixelsRef} aria-hidden="true" />

      <div className="pj-wall" aria-hidden="true">
        {tiles.map((tile) => (
          <img
            alt=""
            className={`pj-wall__img${tile.slug === focusSlug ? " is-hot" : ""}`}
            key={tile.id}
            loading="lazy"
            src={tile.src}
            style={tile.style}
          />
        ))}
      </div>

      <div className="pj-haze" aria-hidden="true" />

      {!openProject && <LandingBackLink slideIndex={1} />}

      <div className="pj-page">
        <header className="pj-masthead">
          <h1>My Projects</h1>
        </header>

        <div className="pj-index">
          {projects.map((project, index) => (
            <button
              className="pj-row"
              key={project.slug}
              onClick={() => setOpenSlug(project.slug)}
              onMouseMove={() => setFocusSlug(project.slug)}
              onMouseLeave={() => setFocusSlug(null)}
              type="button"
            >
              <span className="pj-row__num">{String(index + 1).padStart(2, "0")}</span>
              <span className="pj-row__main">
                <span className="pj-row__name">{project.name}</span>
                <span className="pj-row__tag">{project.tagline}</span>
              </span>
              <span className="pj-row__meta">
                <span>{project.year}</span>
                <span>{project.language.split(" / ").join(" · ")}</span>
                {project.status ? <span className="pj-row__status">{project.status}</span> : null}
                <em className="pj-row__open">Open -&gt;</em>
              </span>
            </button>
          ))}
        </div>
      </div>

      {openProject ? (
        <StudyScreen
          onClose={() => setOpenSlug(null)}
          onOpen={setOpenSlug}
          onPage={setSliderPage}
          page={sliderPage}
          pageCount={pageCount}
          pages={sliderPages}
          project={openProject}
        />
      ) : null}
    </motion.main>
  );
}

function StudyScreen({
  project,
  pages,
  page,
  pageCount,
  onPage,
  onOpen,
  onClose
}: {
  project: Project;
  pages: string[][];
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  onOpen: (slug: string) => void;
  onClose: () => void;
}) {
  const isPhone = project.media === "phone";

  return (
    <section aria-label={`${project.name} case study`} className="pj-study">
      <button className="pj-study__close" onClick={onClose} type="button">
        &lt;- My Projects
      </button>

      {/* key remounts on project switch so the fade replays over the
          constant backdrop */}
      <div className="pj-study__inner" key={project.slug}>
        <div className="pj-study__info">
          <h2>{project.name}</h2>
          <p className="pj-study__kicker">{project.tagline}</p>
          <p className="pj-study__desc">{project.description}</p>
          <div aria-label={`${project.name} tech stack`} className="pj-study__pills">
            {project.topics.map((topic) => (
              <span key={topic}>{topic}</span>
            ))}
          </div>
          <nav aria-label="Other projects" className="pj-study__nav">
            {projects
              .filter((other) => other.slug !== project.slug)
              .map((other) => (
                <button key={other.slug} onClick={() => onOpen(other.slug)} type="button">
                  {other.name} -&gt;
                </button>
              ))}
          </nav>
        </div>

        <div
          aria-label={`${project.name} screenshots`}
          aria-roledescription="carousel"
          className="pj-slider"
        >
          <button
            aria-label="Previous"
            className="pj-slider__arrow"
            onClick={() => onPage((page - 1 + pageCount) % pageCount)}
            type="button"
          >
            <svg fill="none" height="19" viewBox="0 0 24 24" width="19" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.1" />
            </svg>
          </button>

          <div className="pj-slider__stage">
            {pages.map((shots, pg) => (
              <div
                className={`pj-slider__page${isPhone ? " pj-slider__page--phones" : ""}${pg === page ? " is-on" : ""}`}
                key={pg}
              >
                {shots.map((src, k) =>
                  isPhone ? (
                    <span className="pj-phone" key={src}>
                      <img alt={`${project.name} screen ${pg * 3 + k + 1}`} src={src} />
                    </span>
                  ) : (
                    <img alt={`${project.name} screenshot ${pg + 1}`} key={src} src={src} />
                  )
                )}
              </div>
            ))}
            <span aria-hidden="true" className="pj-slider__counter">
              {page + 1} / {pageCount}
            </span>
          </div>

          <button
            aria-label="Next"
            className="pj-slider__arrow"
            onClick={() => onPage((page + 1) % pageCount)}
            type="button"
          >
            <svg fill="none" height="19" viewBox="0 0 24 24" width="19" aria-hidden="true">
              <path d="M9 5l7 7-7 7" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.1" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
