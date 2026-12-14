# BlockHue

An independent block palette tool for Minecraft Java Edition, targeting 26.3. No build step or backend is required.

**Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.**

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Choose a starting block, switch between Hue / Saturation and Hue / Value, and adjust the match radius. Click a chart marker or a nearby block’s **+** to add it to your palette. **Copy palette** exports one Minecraft block ID per line. Your settings and palette are saved in the current browser.

Switch to **Color Bridge** to choose blocks A and B. The chart draws their transition along the shortest hue arc, and the sidebar shows the full 3D HSV distance. **Bridge tolerance** controls how far a match can sit from that transition. Results are ranked by distance to the line, and the percentage toward B indicates where the block fits along it. The chart shows a 2D projection, but both views rank matches using all three HSV channels.

Under **Axis scale**, select **Fit blocks** to center and zoom both axes around the current endpoints and matches. **Custom** lets you enter the center and total span of each axis; saturation and value keep separate vertical settings. **Default** restores the original view. These controls change the chart viewport, not which blocks qualify as matches.

## Color sources

The catalog contains 1,285 blocks with representative textures from the Java Edition 26.3 client, including Smooth Sandstone and its slab and stairs. BlockHue uses a matching texture where available and otherwise follows the block’s model references. HSV values are computed from the average RGB of sufficiently opaque pixels. These are texture previews, not full in-game renders: they do not account for lighting, biome tint, or all visible faces. Block textures are owned by Mojang Studios / Microsoft.

The nearby list omits select decorative or technical variants, which can still be found in the block picker. Distance is Euclidean over saturation and value percentage points and half the shortest circular hue difference in degrees. Both chart views use the same 3D metric, whether measuring distance from one block or from the bridge between two blocks.

To regenerate the catalog and previews, install Pillow and run `python3 scripts/build_catalog.py /path/to/client.jar` with a Java Edition 26.3 client JAR. The hosted app serves the generated catalog and images, not the client JAR.

## Deploy to GitHub Pages

1. Push this project to a GitHub repository. Keep `index.html`, `style.css`, `app.js`, `.nojekyll`, and the entire `assets/` directory at the repository root. The `scripts/` directory is optional for hosting.
2. In the repository, open **Settings → Pages**. Under **Build and deployment**, select **Deploy from a branch**, then choose `main` and `/ (root)` and click **Save**.
3. Once GitHub publishes the site, open `https://YOUR-USERNAME.github.io/YOUR-REPO/`. If the repository is named `YOUR-USERNAME.github.io`, open `https://YOUR-USERNAME.github.io/` instead.

There is no build step or server to deploy. Asset URLs are relative, so the same files work at the GitHub Pages root or under a repository path. Before publishing, add the site operator’s name and contact email to the footer in `index.html`. Review the [Minecraft Usage Guidelines](https://www.minecraft.net/en-us/usage-guidelines) before republishing the bundled textures.
