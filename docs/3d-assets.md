# 3D tools and assets for the Underground scene

What the schematic Underground scene ([components/ttc/underground/](../components/ttc/underground/)) uses to look realistic, why, and under what licence. Everything here is open source or CC0 and is loaded only when a viewer goes underground. The scene stays labelled schematic: these assets change how it looks, not what it claims.

## Chosen

| What | Source | Licence | Size in repo | Used for |
| --- | --- | --- | --- | --- |
| three 0.187 | [threejs.org](https://threejs.org) | MIT | npm | Renderer, PBR materials, `RoomEnvironment` reflections, `RoundedBoxGeometry` train cars |
| postprocessing 6.39.6 | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | Zlib | npm | Bloom on lamps, lit windows and signals; AgX filmic tone mapping; SMAA |
| n8ao 2.1.1 | [N8python/n8ao](https://github.com/N8python/n8ao) | CC0 | npm | Screen-space ambient occlusion (contact shadows in corners, under benches, between cars) |
| Jost (variable) | [@fontsource-variable/jost](https://fontsource.org/fonts/jost) | OFL 1.1 | npm | Station names on the walls and trim strips |
| Tiles054 | [ambientCG](https://ambientcg.com/view?id=Tiles054) | CC0 | 0.4 MB (colour 1024, normal 512, roughness 256) | Glazed wall tiles, tinted per station |
| Granite002A | [ambientCG](https://ambientcg.com/view?id=Granite002A) | CC0 | 0.5 MB | Platform floors |
| Concrete046 | [ambientCG](https://ambientcg.com/view?id=Concrete046) | CC0 | 0.3 MB | Tunnel lining, end walls, track bed in stations |
| Gravel043 | [ambientCG](https://ambientcg.com/view?id=Gravel043) | CC0 | 0.15 MB | Ballast between and under the tracks |

Textures were downloaded once from ambientCG as 1K JPG sets. Only the colour, OpenGL normal and roughness maps were kept, then resized and recompressed (macOS `sips`) into [public/textures/underground/](../public/textures/underground/), 1.3 MB in all. Trains, rails, sleepers, signals, columns and benches are built in code, so they bend around curves, take each line's colour and need no downloaded models.

## TTC design cues (reference only)

Public descriptions of the original Line 1 and 2 stations ([Toronto Subway typeface, Wikipedia](https://en.wikipedia.org/wiki/Toronto_Subway_(typeface)); [Transit Toronto](https://transittoronto.ca/subway/5009.shtml)) describe walls of coloured Vitrolite glass tiles, each station with its own colour scheme. Station names were sandblasted into the tiles, across the tile joints, and painted in a contrasting colour. Names also repeated along a trim strip near the ceiling. The scene follows those cues generically: per-station two-tone tile tints from a muted palette, large names across the tiles, and a repeated name on the trim.

Deliberately not used: the TTC logo, official signage artwork, the TTC's own typefaces (the original Toronto Subway face and the TTC's 2013 Bloor-Yonge revision) and fleet liveries such as the Toronto Rocket. This is an independent project and must not look official. Jost, a geometric sans, stands in for the lettering.

## Considered and rejected

- **Poly Haven** (CC0 assets): the assets are fine, but its API terms differ by page on commercial use, and ambientCG covered every material needed. Not used.
- **Sketchfab models of TTC trains or stations**: downloads need an account, and the licences vary (often CC-BY, sometimes non-commercial), and many copy real liveries. Not used.
- **Kenney and Quaternius kits** (CC0): low-poly and stylised, which looks less real than textured geometry built from code. Not used.
- **Google Photorealistic 3D Tiles underground**: Google has no underground coverage, and its terms forbid deriving models from its imagery. The street-level 3D map keeps its optional Google mode.
- **KTX2/Basis texture compression (gltf-transform)**: worth it for larger sets; at 1.3 MB of JPEGs the extra transcoder was not.

## Performance

**Quality** in the underground card switches between High (ambient occlusion, bloom, SMAA, normal maps, device pixel ratio up to 1.75) and Low (direct render with tone mapping, no normal maps, pixel ratio 1). It defaults to Low on phones and on machines reporting 4 or fewer CPU cores or 4 GB or less memory, and the choice is remembered in this browser. Sleepers are drawn only within about 600 m of the camera and move with it.
