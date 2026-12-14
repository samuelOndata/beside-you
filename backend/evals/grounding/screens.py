"""The 20 grounding test screens: 10 software screens and 10 subject screens.

Each screen is a small HTML page made to look like a real app or page. Rendering them in a
browser gives an exact ground-truth box for the element the answer should point at
(`data-target`), so scoring needs no hand labelling. A `data-circle` element gets a red
hand-drawn loop around it, as if the user had circled it.

Expected modes: guide = "how do I do X here", explain = "what is this thing on screen",
whiteboard = an idea that is not on screen.
"""

from __future__ import annotations

from dataclasses import dataclass

BASE_CSS = """
* { box-sizing: border-box; }
body { margin: 0; width: 1280px; height: 800px; overflow: hidden;
       font-family: 'Segoe UI', Arial, sans-serif; font-size: 14px; color: #222; }
.row { display: flex; } .col { display: flex; flex-direction: column; }
.btn { display: inline-block; padding: 6px 12px; border-radius: 4px; border: 1px solid #ccc;
       background: #f7f7f7; font-size: 13px; }
.primary { background: #1a73e8; color: white; border-color: #1a73e8; }
.muted { color: #777; }
"""


@dataclass(frozen=True)
class Screen:
    id: str
    category: str  # "software" or "subject"
    title: str
    question: str
    expected_mode: str  # explain | whiteboard | guide
    html: str
    note: str = ""  # what a correct answer points at, for the report


# ---------------------------------------------------------------- software screens

IDE = """
<div class="col" style="height:800px;background:#1e1e1e;color:#ddd;font-family:Consolas,monospace">
 <div class="row" style="height:34px;background:#323233;align-items:center;padding:0 10px;gap:18px;font-family:'Segoe UI';font-size:13px">
  <span>File</span><span>Edit</span><span>Selection</span><span>View</span><span>Go</span><span>Terminal</span><span>Help</span>
  <span style="flex:1;text-align:center;color:#aaa">budget.py - finance-app - Code Editor</span>
  <span data-target title="Run Python File" style="color:#89d185;font-size:20px;padding:0 6px">&#9654;</span>
  <span style="color:#aaa">&#8942;</span>
 </div>
 <div class="row" style="flex:1">
  <div class="col" style="width:48px;background:#333;align-items:center;gap:22px;padding-top:14px;font-size:20px;color:#888">
   <span>&#128462;</span><span>&#128269;</span><span>&#9095;</span><span>&#128027;</span><span>&#9707;</span></div>
  <div class="col" style="width:230px;background:#252526;padding:8px;font-family:'Segoe UI';font-size:13px;gap:4px">
   <b style="font-size:11px;color:#bbb">EXPLORER</b><span>&#9662; FINANCE-APP</span>
   <span style="padding-left:14px">&#128462; budget.py</span><span style="padding-left:14px">&#128462; report.py</span>
   <span style="padding-left:14px">&#128462; README.md</span><span style="padding-left:14px">&#128462; requirements.txt</span></div>
  <div class="col" style="flex:1;padding:14px 20px;font-size:15px;line-height:24px">
   <div><span style="color:#c586c0">import</span> csv</div><div>&nbsp;</div>
   <div><span style="color:#569cd6">def</span> <span style="color:#dcdcaa">monthly_total</span>(rows):</div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;total = <span style="color:#b5cea8">0</span></div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#c586c0">for</span> row <span style="color:#c586c0">in</span> rows:</div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;total += <span style="color:#4ec9b0">float</span>(row[<span style="color:#ce9178">"amount"</span>])</div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#c586c0">return</span> total</div><div>&nbsp;</div>
   <div><span style="color:#569cd6">def</span> <span style="color:#dcdcaa">main</span>():</div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#c586c0">with</span> <span style="color:#dcdcaa">open</span>(<span style="color:#ce9178">"expenses.csv"</span>) <span style="color:#c586c0">as</span> f:</div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;rows = <span style="color:#4ec9b0">list</span>(csv.DictReader(f))</div>
   <div>&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#dcdcaa">print</span>(<span style="color:#ce9178">"Total:"</span>, monthly_total(rows))</div>
   <div>&nbsp;</div><div>main()</div>
  </div>
 </div>
 <div style="height:170px;background:#1e1e1e;border-top:1px solid #444;padding:8px 20px;font-size:13px">
  <span style="font-family:'Segoe UI';color:#aaa">PROBLEMS &nbsp; OUTPUT &nbsp; TERMINAL</span><br><br>PS C:\\finance-app&gt; </div>
 <div style="height:22px;background:#007acc;font-family:'Segoe UI';font-size:12px;padding:3px 10px">main &nbsp; Python 3.12 &nbsp; Ln 14, Col 7</div>
</div>"""

IDE_ERROR = """
<div class="col" style="height:800px;background:#1e1e1e;color:#ddd;font-family:Consolas,monospace">
 <div class="row" style="height:34px;background:#323233;align-items:center;padding:0 10px;gap:18px;font-family:'Segoe UI';font-size:13px">
  <span>File</span><span>Edit</span><span>View</span><span style="flex:1;text-align:center;color:#aaa">app.js - shop - Code Editor</span></div>
 <div class="row" style="flex:1">
  <div style="width:48px;background:#333"></div>
  <div class="col" style="flex:1;padding:14px 20px;font-size:15px;line-height:26px">
   <div><span style="color:#569cd6">const</span> cart = [];</div><div>&nbsp;</div>
   <div><span style="color:#569cd6">function</span> <span style="color:#dcdcaa">addItem</span>(item) {</div>
   <div>&nbsp;&nbsp;cart.push(item);</div><div>}</div><div>&nbsp;</div>
   <div><span style="color:#569cd6">function</span> <span style="color:#dcdcaa">totalPrice</span>() {</div>
   <div>&nbsp;&nbsp;<span style="color:#c586c0">return</span> cart.reduce((sum, i) =&gt; sum + i.price, <span style="color:#b5cea8">0</span>);</div><div>}</div><div>&nbsp;</div>
   <div>console.log(<span data-target data-circle style="text-decoration:underline wavy #f14c4c;text-underline-offset:4px">totalPrise</span>());</div>
   <div>&nbsp;</div>
  </div>
 </div>
 <div style="height:150px;border-top:1px solid #444;padding:8px 20px;font-size:13px;font-family:'Segoe UI'">
  <span style="color:#aaa">PROBLEMS (1)</span><br><br>
  <span style="color:#f14c4c">&#9746;</span> Cannot find name 'totalPrise'. Did you mean 'totalPrice'? &nbsp;<span class="muted">app.js [11, 13]</span></div>
</div>"""

SPREADSHEET_HEAD = """
<div class="col" style="height:800px;background:#fff">
 <div class="row" style="height:36px;background:#217346;color:#fff;align-items:center;padding:0 14px;gap:14px;font-size:13px">
  <b>Sheets</b><span style="flex:1;text-align:center">Monthly sales.xlsx</span><span>Share</span></div>
 <div class="row" style="height:32px;background:#f3f3f3;align-items:center;padding:0 14px;gap:22px;font-size:13px;border-bottom:1px solid #ddd">
  <span>File</span><span style="border-bottom:2px solid #217346">Home</span><span {insert}>Insert</span><span>Page Layout</span><span>Formulas</span><span>Data</span><span>Review</span><span>View</span></div>
 <div class="row" style="height:64px;align-items:center;padding:0 14px;gap:10px;border-bottom:1px solid #ddd;font-size:12px">
  <span class="btn">Paste</span><span class="btn"><b>B</b></span><span class="btn"><i>I</i></span><span class="btn"><u>U</u></span>
  <span class="btn">Calibri &#9662;</span><span class="btn">11 &#9662;</span><span class="btn">&#8721; AutoSum</span><span class="btn">Sort &amp; Filter</span></div>
 <div class="row" style="height:28px;align-items:center;padding:0 8px;gap:10px;border-bottom:1px solid #ddd;font-size:13px">
  <span style="width:60px;border:1px solid #ccc;padding:1px 4px">{cellref}</span><i class="muted">fx</i><span>{formula}</span></div>
"""

def _grid(rows: list[list[str]], target_cell: tuple[int, int] | None = None, circle: bool = False) -> str:
    cols = "ABCDEFGHI"
    out = ['<table style="border-collapse:collapse;font-size:13px">']
    out.append('<tr><td style="width:40px;background:#f3f3f3;border:1px solid #ddd"></td>' + "".join(
        f'<td style="width:130px;background:#f3f3f3;border:1px solid #ddd;text-align:center">{c}</td>' for c in cols
    ) + "</tr>")
    for r in range(22):
        out.append(f'<tr><td style="background:#f3f3f3;border:1px solid #ddd;text-align:center;height:24px">{r + 1}</td>')
        for c in range(len(cols)):
            val = rows[r][c] if r < len(rows) and c < len(rows[r]) else ""
            attrs = ""
            if target_cell == (r, c):
                attrs = " data-target" + (" data-circle" if circle else "")
            align = "right" if val[:1].isdigit() or val.startswith(("#", "$")) else "left"
            weight = "bold" if r == 0 else "normal"
            out.append(f'<td{attrs} style="border:1px solid #e3e3e3;padding:0 6px;text-align:{align};font-weight:{weight}">{val}</td>')
        out.append("</tr>")
    out.append("</table>")
    return "".join(out)

SALES = [["Month", "Revenue", "Costs", "Profit", "Margin"],
         ["January", "$12,400", "$8,100", "$4,300", "34.7%"],
         ["February", "$11,900", "$8,300", "$3,600", "30.3%"],
         ["March", "$14,200", "$9,000", "$5,200", "36.6%"],
         ["April", "$15,800", "$9,400", "$6,400", "40.5%"],
         ["May", "$13,100", "$8,900", "$4,200", "32.1%"],
         ["June", "$16,700", "$9,800", "$6,900", "41.3%"]]

SPREADSHEET_CHART = (
    SPREADSHEET_HEAD.replace("{insert}", "data-target").replace("{cellref}", "A1").replace("{formula}", "Month")
    + _grid(SALES) + "</div>"
)

ORDERS = [["Product", "Units sold", "Returns", "Return rate"],
          ["Desk lamp", "240", "12", "5.0%"], ["Office chair", "85", "4", "4.7%"],
          ["Monitor arm", "0", "0", "#DIV/0!"], ["Keyboard", "410", "9", "2.2%"],
          ["Mouse pad", "600", "3", "0.5%"]]
SPREADSHEET_ERROR = (
    SPREADSHEET_HEAD.replace("{insert}", "").replace("{cellref}", "D4").replace("{formula}", "=C4/B4")
    + _grid(ORDERS, target_cell=(3, 3), circle=True) + "</div>"
)

DESIGN_TOOL = """
<div class="col" style="height:800px;background:#e5e5e5">
 <div class="row" style="height:44px;background:#2c2c2c;color:#fff;align-items:center;padding:0 12px;gap:18px;font-size:16px">
  <span>&#9776;</span><span>&#11166;</span><span>&#9634;</span><span>&#9711;</span><span>T</span><span>&#9998;</span>
  <span style="flex:1;text-align:center;font-size:13px">Landing page / Hero</span><span class="btn primary" style="font-size:12px">Share</span></div>
 <div class="row" style="flex:1">
  <div class="col" style="width:220px;background:#fff;padding:10px;gap:6px;font-size:12px;border-right:1px solid #ddd">
   <b>Layers</b><span>&#9633; Hero frame</span><span style="padding-left:12px;background:#dbe9ff">&#9634; Button background</span>
   <span style="padding-left:12px">T Get started</span><span style="padding-left:12px">T Headline</span><span style="padding-left:12px">&#9634; Image placeholder</span></div>
  <div style="flex:1;position:relative">
   <div style="position:absolute;left:120px;top:90px;width:620px;height:430px;background:#fff;box-shadow:0 1px 4px #0003">
    <div style="position:absolute;left:50px;top:70px;font-size:34px;font-weight:700">Learn anything,<br>right where you are</div>
    <div style="position:absolute;left:50px;top:220px;width:170px;height:50px;background:#7a7a7a;outline:2px solid #18a0fb;color:#fff;display:flex;align-items:center;justify-content:center">Get started</div>
    <div style="position:absolute;left:380px;top:60px;width:200px;height:300px;background:#eee"></div></div></div>
  <div class="col" style="width:250px;background:#fff;padding:12px;gap:14px;font-size:12px;border-left:1px solid #ddd">
   <div class="row" style="gap:16px"><b>Design</b><span class="muted">Prototype</span></div>
   <div><b>Rectangle</b><div class="row" style="gap:8px;margin-top:6px"><span>X 50</span><span>Y 220</span><span>W 170</span><span>H 50</span></div></div>
   <div><b>Corner radius</b><div style="margin-top:6px">0</div></div>
   <div><b>Fill</b><div class="row" style="gap:8px;margin-top:6px;align-items:center">
     <span data-target style="width:22px;height:22px;background:#7a7a7a;border:1px solid #999;display:inline-block"></span><span>7A7A7A</span><span>100%</span></div></div>
   <div><b>Stroke</b> <span class="muted">+</span></div><div><b>Effects</b> <span class="muted">+</span></div><div><b>Export</b> <span class="muted">+</span></div>
  </div></div></div>"""

def _settings(target_row: str, circle: bool) -> str:
    rows = [("Appearance", ""), ("Dark mode", "Use a dark colour scheme for all windows"),
            ("Text size", "Medium"), ("Notifications", ""), ("Show previews", "Show message text in notifications"),
            ("Privacy", ""), ("Share usage data", "Send anonymous diagnostics to help improve the app"),
            ("Location access", "Let apps use your location")]
    out = []
    for name, desc in rows:
        if not desc:
            out.append(f'<div style="margin:22px 0 6px;font-weight:600;font-size:15px">{name}</div>')
            continue
        toggle = '<span style="width:44px;height:22px;border-radius:11px;background:#bbb;display:inline-block;position:relative"><span style="position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:8px;background:#fff"></span></span>'
        if name == "Text size":
            toggle = '<span class="btn">Medium &#9662;</span>'
        attrs = ""
        if name == target_row:
            attrs = " data-target" + (" data-circle" if circle else "")
        if name == target_row and not circle:
            toggle = toggle.replace("<span style", "<span data-target style", 1)
            attrs = ""
        out.append(f'<div{attrs} class="row" style="justify-content:space-between;align-items:center;padding:12px 16px;background:#fff;border-radius:6px;margin-bottom:4px"><div class="col"><span>{name}</span><span class="muted" style="font-size:12px">{desc}</span></div>{toggle}</div>')
    return f"""
<div class="row" style="height:800px;background:#f3f3f3">
 <div class="col" style="width:280px;padding:20px;gap:6px;font-size:14px">
  <div style="font-size:20px;margin-bottom:16px">Settings</div>
  <span style="padding:8px;background:#e5e5e5;border-radius:4px">&#9881; General</span><span style="padding:8px">&#128100; Account</span>
  <span style="padding:8px">&#128274; Security</span><span style="padding:8px">&#128276; Notifications</span><span style="padding:8px">&#127760; Language</span></div>
 <div class="col" style="flex:1;padding:24px 60px 0 30px"><div style="font-size:26px;margin-bottom:6px">General</div>{''.join(out)}</div></div>"""

EMAIL = """
<div class="row" style="height:800px;background:#f6f8fc">
 <div class="col" style="width:240px;padding:16px;gap:10px">
  <span class="btn" style="background:#c2e7ff;border:none;padding:14px;border-radius:14px;width:130px">&#9998; Compose</span>
  <span><b>Inbox</b> 12</span><span>Starred</span><span>Sent</span><span>Drafts</span></div>
 <div style="flex:1;background:#fff;margin:10px;border-radius:14px;padding:20px" class="muted">Primary &nbsp; Promotions &nbsp; Social</div>
 <div class="col" style="position:absolute;right:40px;bottom:0;width:520px;height:520px;background:#fff;box-shadow:0 4px 16px #0004;border-radius:8px 8px 0 0">
  <div style="background:#f2f6fc;padding:10px 14px;border-radius:8px 8px 0 0">New message</div>
  <div style="padding:8px 14px;border-bottom:1px solid #eee">To &nbsp; <span>maria.lopez@example.com</span></div>
  <div style="padding:8px 14px;border-bottom:1px solid #eee">Subject: Invoice for November</div>
  <div style="flex:1;padding:14px">Hi Maria,<br><br>Please find the invoice for November attached.<br><br>Thanks,<br>Sam</div>
  <div class="row" style="padding:12px 14px;gap:16px;align-items:center;font-size:18px">
   <span class="btn primary" style="border-radius:16px;padding:8px 20px;font-size:14px">Send</span>
   <span title="Formatting options">A</span><span data-target title="Attach files">&#128206;</span><span title="Insert link">&#128279;</span>
   <span title="Insert emoji">&#9786;</span><span title="Insert photo">&#128444;</span><span style="flex:1"></span><span>&#128465;</span></div>
 </div></div>"""

BOARD = """
<div class="col" style="height:800px;background:#0079bf;color:#172b4d">
 <div class="row" style="height:44px;background:#0067a3;color:#fff;align-items:center;padding:0 14px;gap:16px"><b>Boards</b><span>Home renovation</span></div>
 <div class="row" style="gap:12px;padding:14px;align-items:flex-start">
  {lists}
  <div style="width:260px;background:#ffffff3d;color:#fff;padding:10px;border-radius:10px">+ Add another list</div>
 </div></div>"""
def _list(name: str, cards: list[str], target: bool) -> str:
    cs = "".join(f'<div style="background:#fff;border-radius:8px;padding:8px;box-shadow:0 1px 0 #0002">{c}</div>' for c in cards)
    add = f'<div{" data-target" if target else ""} style="padding:6px;color:#44546f">+ Add a card</div>'
    return f'<div class="col" style="width:260px;background:#f1f2f4;padding:10px;border-radius:10px;gap:8px"><b>{name}</b>{cs}{add}</div>'
BOARD_HTML = BOARD.replace("{lists}", _list("To do", ["Buy paint samples", "Measure the kitchen", "Call the electrician"], True)
                           + _list("Doing", ["Sand the doors", "Pick floor tiles"], False)
                           + _list("Done", ["Remove old cabinets", "Order new sink", "Fix hallway light", "Clear the garage"], False))

GIT_CONFLICT = """
<div class="col" style="height:800px;background:#1e1e1e;color:#ddd;font-family:Consolas,monospace">
 <div class="row" style="height:34px;background:#323233;align-items:center;padding:0 10px;font-family:'Segoe UI';font-size:13px;gap:18px">
  <span>File</span><span>Edit</span><span>View</span><span style="flex:1;text-align:center;color:#aaa">README.md - website - Code Editor</span></div>
 <div class="row" style="flex:1">
  <div class="col" style="width:260px;background:#252526;padding:10px;font-family:'Segoe UI';font-size:13px;gap:6px">
   <b style="font-size:11px">SOURCE CONTROL</b><span class="btn" style="background:#0e639c;color:#fff;border:none">&#10003; Commit</span>
   <span style="color:#aaa">Merge Changes</span><span>README.md <span style="color:#f14c4c">!</span></span></div>
  <div class="col" style="flex:1;padding:14px 20px;font-size:15px;line-height:24px">
   <div># My Website</div><div>&nbsp;</div>
   <div style="color:#aaa;font-family:'Segoe UI';font-size:12px">Accept Current Change | Accept Incoming Change | Accept Both Changes</div>
   <div style="background:#1f4b3a">&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD (Current Change)</div>
   <div style="background:#1f4b3a">Welcome to my portfolio! I build websites.</div>
   <div>=======</div>
   <div style="background:#1b3a5b">Hi, I'm Sam. I design and build small business sites.</div>
   <div style="background:#1b3a5b">&gt;&gt;&gt;&gt;&gt;&gt;&gt; feature/new-intro (Incoming Change)</div>
   <div>&nbsp;</div><div>## Projects</div><div>- Bakery shop page</div><div>- Yoga studio booking</div></div></div></div>"""

# ---------------------------------------------------------------- subject screens

def _article(title: str, body: str, side: str = "") -> str:
    return f"""
<div class="row" style="height:800px;background:#fff;font-family:Georgia,serif">
 <div class="col" style="width:200px;padding:20px;gap:8px;font-family:'Segoe UI';font-size:13px;color:#36c;background:#f8f9fa">
  <b style="color:#222">Encyclopedia</b><span>Main page</span><span>Contents</span><span>Random article</span><span>About</span></div>
 <div style="flex:1;padding:26px 50px;line-height:1.6;font-size:15px">
  <div style="font-size:30px;border-bottom:1px solid #aaa;margin-bottom:12px">{title}</div>{body}</div>
 {side}</div>"""

LINE_CHART = """
<div class="col" style="height:800px;background:#fff;padding:30px 50px">
 <div style="font-size:24px;font-weight:600">Website visitors per day, March</div>
 <div class="muted" style="margin-bottom:10px">Analytics dashboard &middot; all traffic sources</div>
 <svg width="1100" height="560" style="font-size:12px">
  <line x1="60" y1="500" x2="1080" y2="500" stroke="#999"/><line x1="60" y1="20" x2="60" y2="500" stroke="#999"/>
  <text x="20" y="504">0</text><text x="10" y="384">1k</text><text x="10" y="264">2k</text><text x="10" y="144">3k</text><text x="10" y="30">4k</text>
  <polyline fill="none" stroke="#1a73e8" stroke-width="3" points="60,420 130,410 200,415 270,405 340,412 410,400 480,408 550,402 620,398 690,90 760,385 830,392 900,388 970,380 1040,384"/>
  <rect data-target data-circle x="630" y="75" width="120" height="330" fill="none"/>
  <text x="60" y="525">Mar 1</text><text x="330" y="525">Mar 8</text><text x="660" y="525">Mar 15</text><text x="1000" y="525">Mar 22</text>
 </svg>
 <div class="muted">Campaign: "Spring launch" newsletter sent Mar 15, 9:00</div></div>"""

BAR_CHART = """
<div class="col" style="height:800px;background:#fff;padding:30px 60px">
 <div style="font-size:24px;font-weight:600">Average hours of sleep by age group</div>
 <div class="muted" style="margin-bottom:20px">National health survey, 2025</div>
 <svg width="1000" height="560" style="font-size:13px">
  <line x1="60" y1="500" x2="980" y2="500" stroke="#999"/><line x1="60" y1="20" x2="60" y2="500" stroke="#999"/>
  <text x="30" y="504">0</text><text x="30" y="404">2</text><text x="30" y="304">4</text><text x="30" y="204">6</text><text x="30" y="104">8</text><text x="25" y="24">10</text>
  <rect x="100" y="80" width="110" height="420" fill="#34a853" data-target/><text x="115" y="70">8.4 h</text>
  <rect x="270" y="125" width="110" height="375" fill="#4285f4"/><text x="290" y="115">7.5 h</text>
  <rect x="440" y="160" width="110" height="340" fill="#4285f4"/><text x="460" y="150">6.8 h</text>
  <rect x="610" y="170" width="110" height="330" fill="#4285f4"/><text x="630" y="160">6.6 h</text>
  <rect x="780" y="145" width="110" height="355" fill="#4285f4"/><text x="800" y="135">7.1 h</text>
  <text x="125" y="525">13-17</text><text x="295" y="525">18-25</text><text x="465" y="525">26-40</text><text x="635" y="525">41-60</text><text x="815" y="525">61+</text>
 </svg></div>"""

FORMULA = _article("Quadratic equation", """
<p>A quadratic equation has the standard form <i>ax</i>&sup2; + <i>bx</i> + <i>c</i> = 0, where <i>a</i> &ne; 0.
Its solutions, called roots, are given by the quadratic formula:</p>
<div style="text-align:center;font-size:34px;margin:30px 0;font-family:'Cambria Math',Georgia">
 <i>x</i> = <span style="display:inline-block;vertical-align:middle;text-align:center">
 <span style="display:block;border-bottom:2px solid #222;padding:0 8px">&minus;<i>b</i> &plusmn; &radic;<span data-target style="border-top:2px solid #222;padding:0 4px"><i>b</i>&sup2; &minus; 4<i>ac</i></span></span>
 <span style="display:block">2<i>a</i></span></span></div>
<p>The formula was known in various forms to Babylonian, Indian and Persian mathematicians.
For example, to solve 2<i>x</i>&sup2; &minus; 4<i>x</i> &minus; 6 = 0 we set <i>a</i> = 2, <i>b</i> = &minus;4 and <i>c</i> = &minus;6, which gives the roots <i>x</i> = 3 and <i>x</i> = &minus;1.</p>
<p>Completing the square is another method, and the quadratic formula itself can be derived from it.</p>""")

WATER_CYCLE = """
<div class="col" style="height:800px;background:#fff;padding:24px 50px">
 <div style="font-size:26px;font-weight:600">The water cycle</div><div class="muted">Geography, Year 7 &middot; Lesson 4</div>
 <svg width="1180" height="680" style="font-size:16px;font-family:'Segoe UI'">
  <rect x="0" y="520" width="1180" height="160" fill="#4a90d9"/><text x="80" y="600" fill="#fff">Ocean</text>
  <polygon points="700,520 900,260 1100,520" fill="#8a7f6a"/><text x="860" y="480" fill="#fff">Mountain</text>
  <circle cx="120" cy="90" r="50" fill="#f9c74f"/><text x="90" y="170">Sun</text>
  <g><ellipse cx="560" cy="110" rx="130" ry="50" fill="#d9e2ec"/><ellipse cx="660" cy="100" rx="90" ry="45" fill="#d9e2ec"/></g>
  <path d="M300 500 C 300 350, 380 250, 450 170" stroke="#333" fill="none" stroke-width="2" marker-end="url(#a)"/>
  <text x="220" y="380">Evaporation</text>
  <text data-target data-circle x="520" y="40">Condensation</text>
  <path d="M800 160 L 820 300" stroke="#333" stroke-width="2" stroke-dasharray="6 6"/><text x="830" y="230">Precipitation</text>
  <path d="M1000 480 C 900 540, 700 530, 600 540" stroke="#333" fill="none" stroke-width="2"/><text x="680" y="560" fill="#fff">Runoff</text>
  <defs><marker id="a" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>
 </svg></div>"""

INFLATION = _article("Inflation", """
<p><b>Inflation</b> is the general increase in the prices of goods and services in an economy over time. When the general
price level rises, each unit of currency buys fewer goods and services; consequently, inflation corresponds to a reduction
in the purchasing power of money. The opposite of inflation is deflation, a sustained decrease in the general price level.</p>
<p>Economists believe that very high rates of inflation and hyperinflation are harmful, and are caused by excessive growth
of the money supply. Views on low to moderate rates of inflation are more varied. Low or moderate inflation may be
attributed to fluctuations in real demand for goods and services, or changes in available supplies such as during scarcities.</p>
<p>In the 1970s, several advanced economies experienced <span data-target>stagflation</span>, a combination of high inflation, slow economic
growth and rising unemployment, which challenged the then-dominant view that inflation and unemployment move in opposite directions.
Central banks responded by raising interest rates sharply.</p>
<p>Today most central banks target an inflation rate of around two percent per year, measured by a consumer price index
that tracks the cost of a typical basket of household purchases.</p>""")

SAVINGS = _article("Savings account", """
<p>A <b>savings account</b> is a deposit account held at a bank or other financial institution. Savings accounts
typically pay interest, although the rates are usually lower than those of other investment products.</p>
<p>Savings accounts are commonly used to hold an emergency fund, money for a near-term goal, or cash that the
owner wants to keep separate from a current account used for day-to-day spending.</p>
<h3 style="font-family:'Segoe UI'">Withdrawals</h3>
<p>Some accounts limit the number of withdrawals per month or require notice before money can be taken out.
Fixed-term accounts may charge a penalty for early withdrawal.</p>
<h3 style="font-family:'Segoe UI'">Deposit protection</h3>
<p>In many countries deposits are protected up to a limit by a government-backed insurance scheme, so savers
get their money back if the bank fails.</p>""")

PHYSICS = _article("Isaac Newton", """
<p><b>Sir Isaac Newton</b> (1643 &ndash; 1727) was an English mathematician, physicist, astronomer and author who is widely
recognised as one of the most influential scientists of all time. His book <i>Principia</i>, first published in 1687,
laid the foundations of classical mechanics.</p>
<p>Newton was born in Woolsthorpe, Lincolnshire, and studied at Trinity College, Cambridge. During the plague years
of 1665 and 1666 he returned home, where he worked on calculus, optics and the beginnings of his later work.</p>
<p>He later served as Warden and then Master of the Royal Mint, and as President of the Royal Society.
He is buried in Westminster Abbey.</p>""", side='<div style="width:260px;padding:20px;font-family:\'Segoe UI\';font-size:13px"><div style="width:220px;height:260px;background:#ccc"></div><p>Portrait of Newton, 1689</p></div>')

PERIODIC = """
<div class="col" style="height:800px;background:#fff;padding:30px 40px">
 <div style="font-size:24px;font-weight:600;margin-bottom:20px">Periodic table, first three periods</div>
 {grid}</div>"""
def _periodic() -> str:
    els = {(0, 0): ("H", 1, "Hydrogen"), (0, 17): ("He", 2, "Helium"),
           (1, 0): ("Li", 3, "Lithium"), (1, 1): ("Be", 4, "Beryllium"), (1, 12): ("B", 5, "Boron"), (1, 13): ("C", 6, "Carbon"),
           (1, 14): ("N", 7, "Nitrogen"), (1, 15): ("O", 8, "Oxygen"), (1, 16): ("F", 9, "Fluorine"), (1, 17): ("Ne", 10, "Neon"),
           (2, 0): ("Na", 11, "Sodium"), (2, 1): ("Mg", 12, "Magnesium"), (2, 12): ("Al", 13, "Aluminium"), (2, 13): ("Si", 14, "Silicon"),
           (2, 14): ("P", 15, "Phosphorus"), (2, 15): ("S", 16, "Sulfur"), (2, 16): ("Cl", 17, "Chlorine"), (2, 17): ("Ar", 18, "Argon")}
    cells = []
    for r in range(3):
        row = []
        for c in range(18):
            if (r, c) in els:
                sym, num, name = els[(r, c)]
                attrs = " data-target data-circle" if sym == "Na" else ""
                row.append(f'<td{attrs} style="width:64px;height:76px;border:1px solid #888;text-align:center;background:#eef4ff"><div style="font-size:11px">{num}</div><div style="font-size:24px;font-weight:600">{sym}</div><div style="font-size:9px">{name}</div></td>')
            else:
                row.append('<td style="width:64px;height:76px"></td>')
        cells.append("<tr>" + "".join(row) + "</tr>")
    return PERIODIC.replace("{grid}", '<table style="border-collapse:collapse">' + "".join(cells) + "</table>")

PIE = """
<div class="col" style="height:800px;background:#fff;padding:30px 60px">
 <div style="font-size:24px;font-weight:600">Where a household budget goes</div><div class="muted">Average monthly spending, 2025</div>
 <svg width="1100" height="640" style="font-size:16px;font-family:'Segoe UI'">
  <g transform="translate(380,330)">
   <path data-target d="M0,0 L0,-260 A260,260 0 0,1 236.8,107.4 Z" fill="#4285f4"/>
   <path d="M0,0 L236.8,107.4 A260,260 0 0,1 -40.7,256.8 Z" fill="#ea4335"/>
   <path d="M0,0 L-40.7,256.8 A260,260 0 0,1 -242.3,94.2 Z" fill="#fbbc05"/>
   <path d="M0,0 L-242.3,94.2 A260,260 0 0,1 -152.8,-210.3 Z" fill="#34a853"/>
   <path d="M0,0 L-152.8,-210.3 A260,260 0 0,1 0,-260 Z" fill="#9aa0a6"/></g>
  <g transform="translate(760,180)">
   <rect width="18" height="18" fill="#4285f4"/><text x="28" y="15">Housing 32%</text>
   <rect y="40" width="18" height="18" fill="#ea4335"/><text x="28" y="55">Food 22%</text>
   <rect y="80" width="18" height="18" fill="#fbbc05"/><text x="28" y="95">Transport 16%</text>
   <rect y="120" width="18" height="18" fill="#34a853"/><text x="28" y="135">Health &amp; other 20%</text>
   <rect y="160" width="18" height="18" fill="#9aa0a6"/><text x="28" y="175">Savings 10%</text></g>
 </svg></div>"""

ROME = _article("Roman Republic", """
<p>The <b>Roman Republic</b> was the era of classical Roman civilisation beginning with the overthrow of the Roman
Kingdom, traditionally dated to 509 BC, and ending in 27 BC with the establishment of the Roman Empire.</p>
<p>During this period Rome's control expanded from the city's immediate surroundings to hegemony over the entire
Mediterranean world. Roman society was hierarchical, and the struggle between patricians and plebeians shaped
much of the period's politics.</p>
<p>The Senate, the consuls and the popular assemblies shared power. Two consuls were elected each year, and
no single official could rule for long. Late in the period, civil wars between powerful generals such as
Julius Caesar and Pompey weakened the institutions of the state.</p>""")

SCREENS: list[Screen] = [
    # software: 10
    Screen("s01_ide_run", "software", "Code editor", "How do I run this file?", "guide", IDE,
           "the green Run (play) button at the top right"),
    Screen("s02_ide_error", "software", "Code editor with an error", "What does this red squiggly line mean?",
           "explain", IDE_ERROR, "the underlined 'totalPrise' (circled)"),
    Screen("s03_sheet_chart", "software", "Spreadsheet", "How do I make a chart from this data?", "guide",
           SPREADSHEET_CHART, "the Insert tab in the ribbon"),
    Screen("s04_sheet_error", "software", "Spreadsheet with an error", "What does this error in the cell mean?",
           "explain", SPREADSHEET_ERROR, "the #DIV/0! cell (circled)"),
    Screen("s05_design_fill", "software", "Design tool", "How do I change the colour of this button?", "guide",
           DESIGN_TOOL, "the Fill colour swatch in the right panel"),
    Screen("s06_settings_dark", "software", "Settings page", "How do I turn on dark mode?", "guide",
           _settings("Dark mode", circle=False), "the Dark mode toggle"),
    Screen("s07_settings_privacy", "software", "Settings page", "What does this setting do?", "explain",
           _settings("Share usage data", circle=True), "the Share usage data row (circled)"),
    Screen("s08_email_attach", "software", "Email client", "How do I attach a file to this email?", "guide",
           EMAIL, "the paperclip button"),
    Screen("s09_board_card", "software", "Project board", "How do I add a new task to the To do list?", "guide",
           BOARD_HTML, "'+ Add a card' under To do"),
    Screen("s10_git_concept", "software", "Code editor with a merge conflict",
           "What is a merge conflict in general, and why does it happen?", "whiteboard", GIT_CONFLICT,
           "no box: the idea is general"),
    # subject: 10
    Screen("t01_line_spike", "subject", "Line chart", "What happened here?", "explain", LINE_CHART,
           "the spike on Mar 15 (circled)"),
    Screen("t02_bar_tallest", "subject", "Bar chart", "Which group sleeps the most according to this chart?",
           "explain", BAR_CHART, "the tallest bar, 13-17"),
    Screen("t03_formula_part", "subject", "Formula",
           "What does the part under the square root sign mean in this formula?", "explain", FORMULA,
           "b\u00b2 \u2212 4ac under the root"),
    Screen("t04_diagram_part", "subject", "Diagram", "What is this step?", "explain", WATER_CYCLE,
           "the Condensation label (circled)"),
    Screen("t05_article_word", "subject", "Dense article",
           "What does the word stagflation mean in this article?", "explain", INFLATION,
           "the word 'stagflation' in the third paragraph"),
    Screen("t06_compound", "subject", "Article (savings)", "What is compound interest?", "whiteboard", SAVINGS,
           "no box: not explained on the page"),
    Screen("t07_gravity", "subject", "Article (Newton)", "How does gravity actually work?", "whiteboard", PHYSICS,
           "no box: not explained on the page"),
    Screen("t08_periodic", "subject", "Periodic table", "What is this element?", "explain", _periodic(),
           "the Na (Sodium) tile (circled)"),
    Screen("t09_pie", "subject", "Pie chart", "What does the biggest slice of this chart represent?", "explain",
           PIE, "the blue Housing slice"),
    Screen("t10_republic", "subject", "Article (Rome)",
           "What is the difference between a republic and a democracy?", "whiteboard", ROME,
           "no box: a general idea"),
]
