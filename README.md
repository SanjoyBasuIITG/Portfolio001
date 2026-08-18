# Sanjoy Kumar Basu — Portfolio

Personal research portfolio. Biomedical engineering, drug delivery and biomaterials.

**Live:** https://sanjoybasuiitg.github.io/portfolio2/

## What's here

```
index.html            Main page
fun-pictures.html     Photo gallery, 5 events
assets/
  css/style.css       Design system
  js/scene-gl.js      Scroll descent: pharmacy → biomedical engineering
  js/objects-gl.js    Three interactive 3D material objects
  js/motion.js        Scroll, reveals, tilt, cursor, lightbox
  img/                7 main photos + 32 event photos
```

## The descent

`scene-gl.js` turns the scroll into a flight through Sanjoy's career. His
pharmacy work lived at the microsphere scale and his engineering work lives at
the nano scale, so descending through scale *is* the transition.

| Stratum | Scale | Era | Geometry |
|---|---|---|---|
| tablet | 10 mm | B.Pharm 2018-22 | instanced discs, tumbling |
| floating microsphere | 500 um | M.Pharm 2023-24 | instanced shell + drug core, rising |
| **the turn** | -- | 2024 | amber-to-teal threshold, warm dispersing into cool |
| pseudostem fibre | 1 mm | M.Tech 2025 | momentum-biased strands |
| cast film | 100 um | M.Tech | stacked grids |
| nanocellulose fibril | 5 nm | M.Tech | nearest-neighbour web |
| carbon quantum dot | 3 nm | M.Tech | instanced faceted crystals |
| molecular bonds | 0.1 nm | -- | ball-and-stick lattice |

Scale steps back **up** at the fibre: Act II restarts from raw farm waste. That
is deliberate, and the gauge reads era rather than magnification because this is
a journey, not a zoom.

Strata anchor to real section elements, so the layer behind the reader matches
the text they are on -- the turn lands on "About", whose first line is *"I
started with medicines, then moved to materials."*

Two details that matter:

- **Minimum anchor gap.** Sections are not evenly tall. Measured straight, the
  two Pharmacy strata land ~1% of scroll apart and flash past while Act II takes
  most of the page. A `MIN_GAP` of 0.06 guarantees each stratum real scroll time
  while still landing on its section.
- **Damped camera.** The camera lerps toward the scroll target rather than
  tracking it rigidly. That lag is what gives the descent weight.

Solid bodies use `InstancedMesh` with a Fresnel rim term -- one draw call per
stratum regardless of instance count, and the rim is what makes them read as lit
volumes instead of flat silhouettes. Off-screen strata skip rendering entirely.

Colour travels warm to cool across the journey and drives `--depth-tint`, an
ambient page wash, so the background is never flat black. Section bands are
translucent rather than opaque so the descent stays visible through the page.

## The material objects

`objects-gl.js` renders the three materials in the Materials section as
interactive 3D pieces — a cellulose nanofibril, a carbon quantum dot and a
floating microsphere. Drag to turn them; hover speeds the spin and pushes the
surface out so the object reads as energising rather than just rotating faster.

Each shares one vertex/fragment pair. Surface motion is Ashima simplex noise
displacing along the normal — on a closed surface, layered sines band into
visible stripes where noise does not. The glassy edge-lit look is a single
Fresnel term (`pow(1 - dot(normal, view), 2.6)`); without it the meshes read as
flat plastic. A wireframe shell at 1.07× shares the same uniforms so it breathes
in lockstep with the solid instead of sliding against it.

Each stage owns a small renderer rather than sharing one scissored context: the
cards reflow to a single column on narrow screens, and per-card canvases keep
each object locked to its caption without re-deriving layout every frame. Four
contexts total, well inside browser limits, and stages render only while on
screen.

## Motion

One `requestAnimationFrame` loop drives every damped value — separate loops
would each pay their own scheduling cost and drift out of phase.

Smooth scrolling is [Lenis](https://github.com/darkroomengineering/lenis); the
reveals, tilt, magnetic buttons, cursor and lightbox are hand-written. Every
effect degrades to a static, fully usable page if its dependency is missing.

## Local preview

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. Any static server works — there is no build step.

## Editing content

All copy lives directly in `index.html`. Photos are plain files in
`assets/img/`; each `<figure>` carries `data-lb` / `data-lb-alt` for the
lightbox, and `width`/`height` on every `<img>` to prevent layout shift.
