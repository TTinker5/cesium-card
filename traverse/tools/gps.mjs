// Saves the GPS orbits the opening globe uses. Feed it CelesTrak's list as text:
//   https://celestrak.org/NORAD/elements/gp.php?GROUP=gps-ops&FORMAT=tle  ->  node tools/gps.mjs gps.txt
// Every line carries a check digit, and any line that fails it stops the run.
import fs from "node:fs";
const t = fs.readFileSync(process.argv[2], "utf8").replace(/\s+/g, " "), out = [];
const ok = (l) => { const c = l.replace(/ /g, ""), n = [...c.slice(0, -1)].reduce((a, x) => a + (x === "-" ? 1 : /\d/.test(x) ? +x : 0), 0) % 10; return n === +c.at(-1); };
for (const m of t.matchAll(/(GPS B[A-Z]+-\d+ \(PRN \d\d\)) (1 (\d+)U (\d\d)(\d{3}\w+) (\d\d)([\d.]+) (-?\.\d+) \S+ \S+ 0 (\d+)) (2 \d+ (\S+) (\S+) (\d+) (\S+) (\S+) (\d\.\d{8}) ?(\d+))/g)) {
  if (!ok(m[2]) || !ok(m[10])) throw new Error("check digit fails for " + m[1]);
  const epoch = new Date(Date.UTC(2000 + +m[6], 0, 1) + (+m[7] - 1) * 864e5).toISOString().slice(0, 23), rev = m[17].slice(0, -1);
  out.push([m[1], `20${m[4]}-${m[5]}`, epoch, m[16], "." + m[13], m[11], m[12], m[14], m[15], 0, "U", m[3], 999, +rev, 0, m[8], 0].join(","));
}
const want = (t.match(/\(PRN/g) || []).length; if (out.length !== want) throw new Error(`read ${out.length} of ${want}`);
fs.writeFileSync(new URL("../data/gps.csv", import.meta.url), out.join("\n") + "\n"); console.log(out.length, "satellites saved");
