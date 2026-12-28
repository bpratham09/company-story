# Animated visuals

`main.cpp` draws five silent scenes with cairo and pipes them to ffmpeg. Its numbers come from `data.tsv`, which the page's own engine writes.

```
node tools/export-video-data.mjs
g++ -std=c++17 -O2 video/main.cpp -o story-video $(pkg-config --cflags --libs cairo freetype2)
mkdir -p clips && ./story-video video/data.tsv video/fonts clips
```

Needs a C++17 compiler, cairo, freetype and ffmpeg. Add a scene number to draw one scene, and a time in seconds to draw one still.
