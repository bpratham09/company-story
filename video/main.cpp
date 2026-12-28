// Animated visuals for the project video. Draws with cairo and pipes frames to ffmpeg.
//   ./story-video <scene|still> ...   see video/README.md
// All figures come from data.tsv, which the page's own engine writes.
#include <cairo/cairo-ft.h>
#include <cairo/cairo.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <functional>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <vector>
#include <ft2build.h>
#include FT_FREETYPE_H

using std::string; using std::vector;
constexpr int W = 1920, H = 1080, FPS = 30;

// ---------- data ----------
struct Year { string label, reading, rawText; double raw, revenue, profit, asFiled; };
struct Filing { string id, form, dropped; int slot; };
struct Finding { string number, group, title, was, now; };
struct Data { string company, headline; vector<Year> years; vector<Filing> filings; vector<Finding> findings; vector<string> trace; } D;

void load(const string& path) {
  std::ifstream in(path); if (!in) { std::cerr << "Cannot open " << path << "\n"; exit(1); }
  string line;
  while (getline(in, line)) {
    vector<string> c; std::stringstream ss(line); string x; while (getline(ss, x, '\t')) c.push_back(x);
    if (c.empty()) continue;
    if (c[0] == "company") D.company = c[1];
    if (c[0] == "headline") D.headline = c[1];
    if (c[0] == "year") D.years.push_back({c[1], c[2], c[4], stod(c[3]), stod(c[5]), stod(c[6]), stod(c[7])});
    if (c[0] == "filing") D.filings.push_back({c[1], c[2], c[4], stoi(c[3])});
    if (c[0] == "finding") D.findings.push_back({c[1], c[2], c[3], c[4], c[5]});
    if (c[0] == "trace") D.trace = c;
  }
}

// ---------- drawing helpers ----------
struct Col { double r, g, b; };
constexpr Col hex(int h) { return {((h >> 16) & 255) / 255., ((h >> 8) & 255) / 255., (h & 255) / 255.}; }
const Col INK = hex(0x16263A), SOFT = hex(0x546072), LINE = hex(0xCBBBD0), PAPER = hex(0xFFFFFF), PLUM = hex(0xA85DB8), PLUMDEEP = hex(0x6E3380),
          PLUMPALE = hex(0xD9B4E1), TINT = hex(0xF6EEF8), TINT2 = hex(0xEBDCEF), BLUE = hex(0x2563A8), RED = hex(0xC23B12), AMBER = hex(0xFFF3E2), AMBERINK = hex(0x7A4300);

double clamp01(double x) { return std::max(0., std::min(1., x)); }
double seg(double t, double a, double b) { return clamp01((t - a) / (b - a)); }                 // progress of a step
double ease(double x) { return x < .5 ? 4 * x * x * x : 1 - pow(-2 * x + 2, 3) / 2; }
double out(double x) { return 1 - pow(1 - x, 3); }
double go(double t, double a, double b) { return ease(seg(t, a, b)); }
double mix(double a, double b, double k) { return a + (b - a) * k; }

enum Weight { REG, MED, SEMI };
cairo_font_face_t* FACE[3];
void fonts(const string& dir) {
  static FT_Library lib; FT_Init_FreeType(&lib);
  const char* n[] = {"Geist-Regular.ttf", "Geist-Medium.ttf", "Geist-SemiBold.ttf"};
  for (int i = 0; i < 3; i++) {
    FT_Face f; if (FT_New_Face(lib, (dir + "/" + n[i]).c_str(), 0, &f)) { std::cerr << "Missing font " << n[i] << "\n"; exit(1); }
    FACE[i] = cairo_ft_font_face_create_for_ft_face(f, FT_LOAD_NO_HINTING);
  }
}

struct Pen {
  cairo_t* c;
  void col(Col k, double a = 1) { cairo_set_source_rgba(c, k.r, k.g, k.b, a); }
  void font(Weight w, double s) { cairo_set_font_face(c, FACE[w]); cairo_set_font_size(c, s); }
  double width(const string& s, Weight w, double size) { font(w, size); cairo_text_extents_t e; cairo_text_extents(c, s.c_str(), &e); return e.x_advance; }
  // align: 0 left, .5 centre, 1 right. y is the baseline.
  void text(const string& s, double x, double y, double size, Weight w, Col k, double a = 1, double align = 0) {
    if (a <= 0) return; double wd = align ? width(s, w, size) : 0; font(w, size); col(k, a); cairo_move_to(c, x - wd * align, y); cairo_show_text(c, s.c_str());
  }
  void round(double x, double y, double w, double h, double r) {
    r = std::min({r, w / 2, h / 2}); cairo_new_sub_path(c);
    cairo_arc(c, x + w - r, y + r, r, -M_PI / 2, 0); cairo_arc(c, x + w - r, y + h - r, r, 0, M_PI / 2);
    cairo_arc(c, x + r, y + h - r, r, M_PI / 2, M_PI); cairo_arc(c, x + r, y + r, r, M_PI, 1.5 * M_PI); cairo_close_path(c);
  }
  void box(double x, double y, double w, double h, double r, Col k, double a = 1) { if (w <= 0 || h <= 0 || a <= 0) return; round(x, y, w, h, r); col(k, a); cairo_fill(c); }
  void line(double x1, double y1, double x2, double y2, double w, Col k, double a = 1) { col(k, a); cairo_set_line_width(c, w); cairo_move_to(c, x1, y1); cairo_line_to(c, x2, y2); cairo_stroke(c); }
  void hatch(double x, double y, double w, double h, double gap, double lw, Col k, double a = 1) {
    if (w <= 0 || h <= 0 || a <= 0) return; cairo_save(c); cairo_rectangle(c, x, y, w, h); cairo_clip(c);
    for (double d = -h; d < w; d += gap) line(x + d, y + h, x + d + h, y, lw, k, a); cairo_restore(c);
  }
  void strike(double x, double y, double w, double k) { if (k > 0) line(x - 4, y, x - 4 + (w + 8) * k, y, 4, RED); }
  void badge(const string& s, double x, double y, double r, bool solid, double a) {
    cairo_new_path(c); cairo_arc(c, x, y, solid ? r : r - 1.5, 0, 2 * M_PI); 
    if (solid) { col(AMBERINK, a); cairo_fill(c); } else { col(PAPER, a); cairo_fill_preserve(c); col(AMBERINK, a); cairo_set_line_width(c, 3); cairo_stroke(c); }
    text(s, x, y + r * .36, r * 1.05, SEMI, solid ? PAPER : AMBERINK, a, .5);
  }
};

string num(double v, int digits) {
  char b[32]; snprintf(b, sizeof b, "%.*f", digits, std::fabs(v)); string s = b;
  if (s.find('.') != string::npos) { while (s.back() == '0') s.pop_back(); if (s.back() == '.') s.pop_back(); }
  return (v < 0 ? "−" : "") + s;
}
string cr(double rupees) { return num(rupees / 1e7, 2); }
string lk(double rupees) { return num(rupees / 1e5, rupees >= 1e7 ? 0 : 1); }

// ---------- scene 1: nineteen filings find their year ----------
void sceneSort(Pen& p, double t) {
  double n = D.years.size();
  p.text("19 filings, in the order they arrived", 100, 130, 60, SEMI, INK, 1 - seg(t, 3.8, 4.3));
  p.text("The same filings, in the year they belong to", 100, 130, 60, SEMI, INK, seg(t, 4.6, 5.2));
  double colW = (W - 200) / n;
  for (int i = 0; i < n; i++) {
    double a = go(t, 4.6 + i * .06, 5.4 + i * .06), x = 100 + i * colW;
    p.text(D.years[i].label, x + colW / 2, 260, 30, SEMI, PLUMDEEP, a, .5);
    p.line(x + 6, 284, x + 6 + (colW - 12) * a, 284, 3, LINE);
    if (D.years[i].reading == "missing") {
      double g = go(t, 7.4, 8.2); p.hatch(x + 6, 512, colW - 12, 92, 14, 2, LINE, g); p.text("No accounts", x + colW / 2, 567, 26, MED, SOFT, g, .5);
    }
  }
  double un = go(t, 9.4, 10.2);
  p.box(100, 800, W - 200, 150, 16, AMBER, un);
  p.text("Date unclear", 140, 886, 36, SEMI, AMBERINK, un);
  p.text("Repaid before it was borrowed", 640, 886, 32, REG, INK, un);

  std::map<int, int> depth; std::map<string, int> seen;
  struct Card { int i; double x, y; }; vector<Card> cs;
  for (int i = 0; i < (int)D.filings.size(); i++) {
    auto& f = D.filings[i]; int col = i % 5, row = i / 5;
    double x0 = 100 + col * 348, y0 = 230 + row * 180, x1, y1;
    if (f.dropped == "duplicate") { int o = seen[f.id]; x1 = cs[o].x; y1 = cs[o].y; }
    else if (f.slot >= 0) { int d = depth[f.slot]++; x1 = 100 + f.slot * colW + 6; y1 = 304 + d * 104; }
    else { x1 = 420; y1 = 829; }
    if (f.dropped != "duplicate") seen[f.id] = i;
    cs.push_back({i, x1, y1});
    double kk = go(t, 4 + (i % 7) * .1, 6 + (i % 7) * .1);
    if (f.slot < 0 && f.dropped == "-") kk = go(t, 9.4, 10.6);
    double in = out(seg(t, .3 + i * .1, .8 + i * .1)), w = mix(320, colW - 12, kk), h = mix(140, 92, kk);
    double x = mix(x0, x1, kk), y = mix(y0, y1, kk) + (1 - in) * 40, a = in;
    if (f.slot < 0 && f.dropped == "-") { // waits below the columns until its problem is shown
      double wait = go(t, 4, 5.4); x = mix(mix(x0, 1000, wait), x1, kk); y = mix(mix(y0, 829, wait), y1, kk); 
      w = mix(320, colW - 12, std::max(wait, kk)); h = mix(140, 92, std::max(wait, kk));
    }
    if (f.dropped == "duplicate") a *= 1 - seg(t, 6.6, 7.2);
    double faded = f.dropped == "replaced" ? go(t, 8.4, 9) : 0;
    double s = (w - 178) / 142;
    p.box(x, y, w, h, 12, PAPER, a);
    p.text(f.id, x + mix(14, 24, s), y + mix(38, 58, s), mix(26, 34, s), SEMI, INK, a * (1 - .5 * faded));
    p.text(f.form, x + mix(14, 24, s), y + mix(70, 100, s), mix(21, 28, s), REG, SOFT, a * (1 - .4 * faded));
    if (faded > 0) p.strike(x + 14, y + 30, p.width(f.id, SEMI, 26), faded);
  }
}

// ---------- scene 2: as typed, then cleaned up ----------
void sceneBars(Pen& p, double t) {
  double m = go(t, 5, 7), fix = go(t, 9.4, 10.6), pro = go(t, 11.6, 12.8);
  p.text("Revenue, exactly as typed", 100, 130, 60, SEMI, INK, 1 - seg(t, 4.7, 5.2));
  p.text("Revenue in one unit, ₹ crore", 100, 130, 60, SEMI, INK, seg(t, 5.5, 6.1));
  double maxRaw = 0, maxClean = 0, up = 0, dn = 0;
  for (auto& y : D.years) { maxRaw = std::max(maxRaw, y.raw); maxClean = std::max(maxClean, y.revenue); up = std::max(up, y.profit); dn = std::max(dn, -y.profit); }
  double n = D.years.size(), cw = (W - 200) / n, base = mix(900, 640, pro), tall = mix(620, 370, pro), bw = 104;
  for (int i = 0; i < n; i++) {
    auto& y = D.years[i]; double cx = 100 + cw * (i + .5), g = out(seg(t, .3 + i * .08, 1.3 + i * .08));
    p.text(y.label, cx, base + 44, 30, MED, SOFT, g, .5);
    if (y.reading == "missing") {
      double a = seg(t, .8, 1.6); p.hatch(cx - cw / 2 + 4, base - tall, cw - 8, tall, 16, 2, LINE, a);
      p.box(cx - 90, base - tall / 2 - 34, 180, 50, 8, TINT, a); p.text("No accounts", cx, base - tall / 2, 28, MED, SOFT, a, .5); continue;
    }
    bool ours = y.reading == "our-reading";
    double clean = ours ? mix(y.asFiled, y.revenue, fix) : y.revenue;
    double h = mix(y.raw / maxRaw, clean / maxClean, m) * tall * g;
    p.round(cx - bw / 2, base - h, bw, h + 8, 8); cairo_save(p.c); cairo_clip(p.c);
    p.box(cx - bw / 2, base - h, bw, h, 0, PLUM); if (ours) p.hatch(cx - bw / 2, base - h, bw, h, 20, 7, PLUMPALE, fix); cairo_restore(p.c);
    p.text(y.rawText, cx, base - h - 16, 34, SEMI, INK, g * (1 - seg(t, 5, 5.6)), .5);
    double la = seg(t, 6.4, 7);
    if (ours) {
      p.text(cr(y.asFiled), cx, base - h - 16, 34, SEMI, INK, la * (1 - seg(t, 9.4, 9.8)), .5);
      p.text(cr(y.revenue), cx, base - h - 16, 34, SEMI, INK, seg(t, 10.2, 10.7), .5);
      double q = seg(t, 7.8, 8.4) * (1 - seg(t, 11.2, 11.7));
      p.text("₹8.91 lakh", cx, base - tall - 40, 32, MED, SOFT, q, .5); double w = p.width("₹8.91 lakh", MED, 32);
      p.strike(cx - w / 2, base - tall - 51, w, go(t, 9.2, 9.8) * (q > 0));
      p.badge("1", cx, base - tall - 104, 24, true, seg(t, 7.8, 8.4));
    } else p.text(cr(y.revenue), cx, base - h - 16, 34, SEMI, INK, la, .5);
  }
  p.line(100, base, W - 100, base, 3, INK);
  if (pro > 0) {
    double zero = 940, ph = 130, a = seg(t, 12.2, 13);
    p.text("Profit or loss, ₹ lakh", 100, 760, 36, SEMI, INK, a);
    for (int i = 0; i < n; i++) {
      auto& y = D.years[i]; if (y.reading == "missing") continue; double cx = 100 + cw * (i + .5), h = std::fabs(y.profit) / up * ph * out(seg(t, 12.4 + i * .1, 13.2 + i * .1));
      if (y.profit < 0) p.box(cx - bw / 2, zero, bw, h, 4, RED); else p.box(cx - bw / 2, zero - h, bw, h, 4, BLUE);
      p.text(lk(y.profit), cx, y.profit < 0 ? zero + h + 38 : zero - h - 14, 30, SEMI, INK, seg(t, 13 + i * .1, 13.4 + i * .1), .5);
    }
    p.line(100, zero, W - 100, zero, 3, INK, a);
  }
}

// ---------- scene 3: one filing, from input to result ----------
void sceneTrace(Pen& p, double t) {
  const auto& T = D.trace; // id, filed, year, unit, revenue, profit, as filed, our reading
  const char* names[] = {"Read the file", "Same shape", "Check it", "Tell the story"}; const char* mods[] = {"parse", "normalise", "clean", "story"};
  double at[] = {0, 5.5, 10.5, 20, 99}; int now = 0; while (now < 3 && t >= at[now + 1]) now++;
  double sw = 400, gap = 40;
  for (int i = 0; i < 4; i++) {
    double x = 100 + i * (sw + gap), on = seg(t, at[i], at[i] + .5) * (i == now ? 1 : 1 - seg(t, at[i + 1], at[i + 1] + .5));
    double in = seg(t, .1 + i * .15, .6 + i * .15);
    p.box(x, 90, sw, 120, 14, TINT2, in); p.box(x, 90, sw, 120, 14, PLUMDEEP, on);
    Col a = on > .5 ? PAPER : INK; p.text(names[i], x + 28, 145, 36, SEMI, a, in); p.text(mods[i], x + 28, 186, 26, REG, on > .5 ? PLUMPALE : SOFT, in);
    if (i < 3) { double k = go(t, at[i + 1] - .5, at[i + 1]); p.line(x + sw + 4, 150, x + sw + 4 + (gap - 8) * k, 150, 5, PLUMDEEP); }
  }
  auto stage = [&](int i) { return seg(t, at[i] + .3, at[i] + .9) * (i == 3 ? 1 : 1 - seg(t, at[i + 1] - .3, at[i + 1])); };

  if (double a = stage(0); a > 0) {
    p.box(360, 300, 1200, 640, 20, PAPER, a);
    vector<std::pair<string, string>> rows = {{"id", T[1]}, {"form", "Accounts"}, {"filed", T[2]}, {"financial_year", T[3]}, {"unit", T[4]}, {"revenue", T[5]}, {"profit", T[6]}};
    for (int i = 0; i < (int)rows.size(); i++) {
      double k = out(seg(t, .9 + i * .25, 1.4 + i * .25)); bool hot = i == 4 || i == 5; double y = 390 + i * 80;
      if (hot) p.box(400, y - 52, 1120, 74, 10, AMBER, a * seg(t, 3.4, 4));
      p.text(rows[i].first, 440, y, 42, REG, SOFT, a * k); p.text(rows[i].second, 900, y, 42, SEMI, INK, a * k);
    }
  }
  if (double a = stage(1); a > 0) {
    vector<vector<string>> rows = {{"Revenue", T[5] + " " + T[4], "₹8,91,000"}, {"Profit", T[6] + " " + T[4], "₹77,000"}, {"Filed", T[2], "30 Oct 2024"}};
    for (int i = 0; i < 3; i++) {
      double y = 330 + i * 200, k = go(t, 6.3 + i * .45, 7.1 + i * .45);
      p.box(260, y, 1400, 160, 16, PAPER, a); p.text(rows[i][0], 310, y + 96, 40, REG, SOFT, a); p.text(rows[i][1], 660, y + 98, 48, MED, INK, a);
      p.line(1070, y + 82, 1070 + 90 * k, y + 82, 5, PLUMDEEP, a); p.text(rows[i][2], 1220, y + 98, 48, SEMI, INK, a * seg(k, .6, 1));
    }
  }
  if (double a = stage(2); a > 0) {
    double before = 0, after = 0; for (size_t i = 1; i + 1 < D.years.size(); i++) if (D.years[i].reading == "our-reading") { before = D.years[i - 1].revenue; after = D.years[i + 1].revenue; }
    double raw = stod(T[5]), base = 880, scale = 430 / after, units[] = {1, 1e5, 1e7}; const char* un[] = {"rupees", "lakhs", "crores"};
    auto bar = [&](double cx, double v, bool ours, double g) {
      double h = std::max(3., v * scale) * g; p.round(cx - 90, base - h, 180, h + 10, 8); cairo_save(p.c); cairo_clip(p.c); p.box(cx - 90, base - h, 180, h, 0, PLUM, a); if (ours) p.hatch(cx - 90, base - h, 180, h, 26, 9, PLUMPALE, a); cairo_restore(p.c); return h; };
    double g = out(seg(t, 11.2, 12)), h1 = bar(420, before, false, g), h2 = bar(1080, after, false, g);
    p.text("₹" + cr(before) + " crore", 420, base - h1 - 22, 40, SEMI, INK, a * g, .5); p.text("₹" + cr(after) + " crore", 1080, base - h2 - 22, 40, SEMI, INK, a * g, .5);
    p.text("2022-23", 420, base + 54, 34, MED, SOFT, a, .5); p.text("2023-24", 750, base + 54, 34, MED, PLUMDEEP, a, .5); p.text("2024-25", 1080, base + 54, 34, MED, SOFT, a, .5);
    double tt[] = {12.6, 14.4, 16.2}, v = 0; int cur = -1; double prev = 0;
    for (int i = 0; i < 3; i++) if (t >= tt[i]) { cur = i; v = mix(prev, raw * units[i], go(t, tt[i], tt[i] + .8)); prev = raw * units[i]; }
    if (cur >= 0) { double h = bar(750, v, cur == 2, 1); string s = cur == 0 ? "₹8.91" : cur == 1 ? "₹8.91 lakh" : "₹8.91 crore"; p.text(s, 750, base - h - 22, 40, SEMI, INK, a * seg(t, tt[cur] + .3, tt[cur] + .8), .5); }
    p.line(260, base, 1240, base, 3, INK, a);
    p.text("Try the same digits as", 1330, 420, 38, MED, SOFT, a * seg(t, 12.2, 12.6));
    for (int i = 0; i < 3; i++) {
      double y = 450 + i * 130, in = seg(t, tt[i] - .3, tt[i]), done = seg(t, tt[i] + .9, tt[i] + 1.3);
      p.box(1330, y, 490, 106, 14, i == 2 ? PLUMDEEP : PAPER, a * in * (i == 2 ? std::max(.0, done) : 1)); if (i == 2) p.box(1330, y, 490, 106, 14, PAPER, a * in * (1 - done));
      Col k = i == 2 && done > .5 ? PAPER : INK; p.text(un[i], 1366, y + 67, 42, SEMI, k, a * in);
      p.text(i == 2 ? "fits both years" : "far too small", 1784, y + 65, 30, REG, i == 2 && done > .5 ? PAPER : SOFT, a * done, 1);
      if (i < 2) p.strike(1366, y + 54, p.width(un[i], SEMI, 42), go(t, tt[i] + .9, tt[i] + 1.4) * (a > .5));
    }
  }
  if (double a = stage(3); a > 0) {
    p.box(260, 320, 1400, 560, 24, AMBER, a); p.badge("1", 350, 420, 34, true, a);
    p.text(D.findings[0].title, 416, 437, 46, SEMI, INK, a);
    p.text(T[7], 416, 540, 64, REG, SOFT, a); double w = p.width(T[7], REG, 64); p.strike(416, 518, w, go(t, 21.4, 22) * (a > .5)); p.text(T[8], 416 + w + 50, 540, 64, SEMI, INK, a * seg(t, 22, 22.5));
    vector<std::pair<string, string>> r = {{"What we did", "Read it as crores and marked the bar"}, {"To be sure", "Check the unit on the original accounts"}};
    for (int i = 0; i < 2; i++) { double k = a * seg(t, 22.6 + i * .6, 23.1 + i * .6); p.text(r[i].first, 416, 670 + i * 90, 36, MED, SOFT, k); p.text(r[i].second, 700, 670 + i * 90, 38, REG, INK, k); }
  }
}

// ---------- scene 4: everything found ----------
void sceneFindings(Pen& p, double t) {
  p.text("Eleven things found in the filings", 100, 130, 60, SEMI, INK, seg(t, 0, .5));
  std::map<string, string> head = {{"verify", "Check against the original papers"}, {"missing", "Missing from the file"}, {"fixed", "Cleaned up"}, {"note", "Good to know"}};
  double y[2] = {230, 230}; string last; int order = 0;
  for (auto& f : D.findings) {
    int c = f.group == "fixed" || f.group == "note"; double x = c ? 1010 : 100, t0 = .8 + order * 1.05;
    if (f.group != last) { if (last != "" && y[c] > 230) y[c] += 26; p.text(head[f.group], x, y[c], 34, SEMI, PLUMDEEP, seg(t, t0 - .2, t0 + .2)); y[c] += 26; last = f.group; }
    bool fix = f.was != "-"; double h = fix ? 112 : 66, a = seg(t, t0, t0 + .4), dx = (1 - out(a)) * 30;
    p.badge(f.number, x + 24 + dx, y[c] + 33, 22, f.group == "verify" || f.group == "missing", a);
    p.text(f.title, x + 66 + dx, y[c] + 44, 30, MED, INK, a);
    if (fix) {
      double w = p.width(f.was, REG, 34), yy = y[c] + 92; p.text(f.was, x + 66 + dx, yy, 34, REG, SOFT, a); p.strike(x + 66, yy - 12, w, go(t, t0 + .45, t0 + .85));
      p.text(f.now, x + 66 + w + 32, yy, 34, SEMI, INK, seg(t, t0 + .75, t0 + 1.05));
    }
    y[c] += h + 14; order++;
  }
}

// ---------- scene 5: the finding ----------
void sceneEnd(Pen& p, double t) {
  double mx = D.years.back().revenue, n = D.years.size(), cw = (W - 200) / n;
  double k = go(t, 1, 4.2), pos = k * (n - 1);
  p.text(D.company, 100, 130, 40, MED, PLUMDEEP, seg(t, 0, .5));
  p.text("Sales grew from ₹18.4 lakh", 100, 250, 96, SEMI, INK, seg(t, .2, .8));
  p.text("to ₹11.25 crore in eight years", 100, 360, 96, SEMI, INK, seg(t, 3.8, 4.5));
  for (int i = 0; i < n; i++) {
    auto& y = D.years[i]; double x = 100 + i * cw, g = out(clamp01(pos - i + 1)) * (t > 1), h = y.revenue / mx * 440 * g;
    if (y.reading == "missing") { p.hatch(x + 4, 560, cw - 8, 440, 16, 2, LINE, g); continue; }
    p.box(x + 14, 1000 - h, cw - 28, h, 6, PLUM); if (y.reading == "our-reading") p.hatch(x + 14, 1000 - h, cw - 28, h, 22, 8, PLUMPALE);
  }
  p.line(100, 1000, W - 100, 1000, 3, INK, seg(t, .4, 1));
  for (int i = 0; i < n; i++) p.text(D.years[i].label, 100 + (i + .5) * cw, 1044, 30, MED, SOFT, seg(t, .4, 1), .5);
}

// ---------- running ----------
struct Scene { string name; double secs; std::function<void(Pen&, double)> draw; };
const vector<Scene> SCENES = {{"1-sorting-the-filings", 14, sceneSort}, {"2-as-typed-and-cleaned", 18, sceneBars}, {"3-one-filing-traced", 28, sceneTrace}, {"4-what-was-found", 17, sceneFindings}, {"5-the-story", 9, sceneEnd}};

void frame(cairo_surface_t* s, const Scene& sc, double t) {
  Pen p{cairo_create(s)}; p.col(TINT); cairo_paint(p.c);
  double a = std::min(seg(t, 0, .25), 1 - seg(t, sc.secs - .35, sc.secs - .05));
  cairo_push_group(p.c); sc.draw(p, t); cairo_pop_group_to_source(p.c); cairo_paint_with_alpha(p.c, a); cairo_destroy(p.c);
}

int main(int argc, char** argv) {
  if (argc < 4) { std::cerr << "Usage: story-video <data.tsv> <font folder> <output folder> [scene number [seconds for a still]]\n"; return 1; }
  load(argv[1]); fonts(argv[2]); string dir = argv[3]; int only = argc > 4 ? atoi(argv[4]) : 0;
  auto* s = cairo_image_surface_create(CAIRO_FORMAT_RGB24, W, H);
  if (argc > 5) { frame(s, SCENES[only - 1], atof(argv[5])); cairo_surface_write_to_png(s, (dir + "/still-" + argv[4] + "-" + argv[5] + ".png").c_str()); return 0; }
  for (int i = 0; i < (int)SCENES.size(); i++) {
    if (only && only != i + 1) continue; const auto& sc = SCENES[i]; string fin = dir + "/" + sc.name + ".mp4", tmp = dir + "/tmp-" + sc.name + ".mp4";
    string cmd = "ffmpeg -y -loglevel error -f rawvideo -pix_fmt bgr0 -s 1920x1080 -r 30 -i - -vf scale=out_color_matrix=bt709:out_range=tv,format=yuv420p -c:v libx264 -preset veryfast -crf 17 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -movflags +faststart '" + tmp + "'";
    FILE* f = popen(cmd.c_str(), "w"); if (!f) return 1;
    for (int n = 0; n < sc.secs * FPS; n++) { frame(s, sc, double(n) / FPS); cairo_surface_flush(s); fwrite(cairo_image_surface_get_data(s), 1, size_t(W) * H * 4, f); }
    if (pclose(f) || rename(tmp.c_str(), fin.c_str())) { std::cerr << "ffmpeg failed on " << sc.name << "\n"; return 1; }
    std::cout << fin << "\n";
  }
}
