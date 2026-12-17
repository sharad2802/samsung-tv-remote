# Graph Report - tvremot  (2026-12-17)

## Corpus Check
- 9 files · ~14,717 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .webmanifest 1)

## Summary
- 118 nodes · 176 edges · 14 communities (8 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 2 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- server.js
- package.json
- server
- connect
- runScene
- scan
- sw.js
- installedFromCandidates
- qr.js
- install-service.sh
- Frame Remote
- FAQ
- CLAUDE.md
- .claude/CLAUDE.md

## God Nodes (most connected - your core abstractions)
1. `server` - 23 edges
2. `Frame Remote` - 12 edges
3. `FAQ` - 10 edges
4. `runScene()` - 9 edges
5. `sendKeys()` - 7 edges
6. `getWs()` - 6 edges
7. `typeText()` - 6 edges
8. `artRequest()` - 6 edges
9. `setArtMode()` - 6 edges
10. `connect()` - 5 edges

## Surprising Connections (you probably didn't know these)
- `dialLaunch()` --calls--> `save()`  [EXTRACTED]
  server.js → server.js  _Bridges community 2 → community 3_
- `getWs()` --calls--> `connect()`  [EXTRACTED]
  server.js → server.js  _Bridges community 2 → community 4_
- `openYoutube()` --calls--> `getWs()`  [EXTRACTED]
  server.js → server.js  _Bridges community 4 → community 3_
- `server` --calls--> `installedFromCandidates()`  [EXTRACTED]
  server.js → server.js  _Bridges community 7 → community 2_
- `server` --calls--> `scan()`  [EXTRACTED]
  server.js → server.js  _Bridges community 5 → community 2_

## Import Cycles
- None detected.

## Communities (14 total, 6 thin omitted)

### Community 0 - "server.js"
Cohesion: 0.08
Nodes (14): cfg, CONFIG, crypto, dgram, FALLBACK_APPS, fs, http, https (+6 more)

### Community 1 - "package.json"
Cohesion: 0.12
Nodes (17): author, dependencies, qrcode@^1.5.4, ws@^8.23.2, description, engines, node, keywords (+9 more)

### Community 2 - "server"
Cohesion: 0.15
Nodes (19): artConnect(), artEmit(), artRequest(), artUpload(), artValue(), body(), connect(), diagnose() (+11 more)

### Community 3 - "connect"
Cohesion: 0.50
Nodes (4): dialLaunch(), discoverDial(), openYoutube(), postText()

### Community 4 - "runScene"
Cohesion: 0.39
Nodes (9): getWs(), launchApp(), launchRest(), parseScript(), resolveApp(), runScene(), sendKeys(), sleep() (+1 more)

### Community 8 - "qr.js"
Cohesion: 0.50
Nodes (4): blocks, draw(), lines, QRCode

### Community 10 - "Frame Remote"
Cohesion: 0.13
Nodes (14): Acknowledgements, Disclaimer, Features, Frame Remote, How it works, License, Project layout, Quick start (+6 more)

### Community 11 - "FAQ"
Cohesion: 0.20
Nodes (10): Can I install it as an app on my phone?, Can it run without a Mac?, Do I need SmartThings or a Samsung account?, Does it work with Samsung The Frame?, FAQ, How do I add an app that is missing from the list?, Is it safe to use?, What is Frame Remote? (+2 more)

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `ws` connect `package.json` to `server.js`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Should `server.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08 - nodes in this community are weakly interconnected._
- **Why does `server` connect `server` to `server.js`, `package.json`, `connect`, `runScene`, `scan`, `installedFromCandidates`?**
  _High betweenness centrality (0.099) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.12418300653594772 - nodes in this community are weakly interconnected._
- **Why does `qrcode` connect `package.json` to `qr.js`, `server`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Should `server` be split into smaller, more focused modules?**
  _Cohesion score 0.14619883040935672 - nodes in this community are weakly interconnected._
- **Should `Frame Remote` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._