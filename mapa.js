/* mapa.js - rysowanie; cala logika wyboru i koloru w logika.js */
(function () {
  "use strict";
  var L_ = window.Logika;
  // liniaProfilu: linia wybrana w panelu do wykresu trybu "rozklad" (null - domyslna)
  var stan = { godz: 15, typ: "wszystkie", tryb: "iloraz", wybrany: null, liniaProfilu: null };
  var dane, punkt, mapa, warstwy = [], podklad, obrysy, okresy, okres, zadanie = 0;
  var TYTUL_PANELU = document.getElementById("panel-tytul").textContent;

  var LEGENDA = {
    iloraz: ["÷1,5 szybciej", "×1,5 wolniej"],
    roznica: ["−60 s szybciej", "+60 s wolniej"],
    rozklad: ["−120 s rozkład daje za dużo czasu", "+120 s za mało"],
    opoznienie: ["1 min przed czasem", "3 min opóźnienia"],
    punktualnosc: ["100% punktualnie", "50% i mniej"]
  };

  function motyw() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "dark") return "ciemny";
    if (t === "light") return "jasny";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "ciemny" : "jasny";
  }

  function ustawPodklad() {
    // Szary podklad bez klucza API (CARTO wymaga go od 2026) - kolor na mapie
    // niesie dane, wiec tlo musi byc neutralne.
    var styl = motyw() === "ciemny" ? "World_Dark_Gray_Base" : "World_Light_Gray_Base";
    if (podklad) mapa.removeLayer(podklad);
    podklad = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/" +
                          styl + "/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 16, attribution: "Podkład &copy; Esri, OpenStreetMap"
    }).addTo(mapa);
  }

  function legenda() {
    var P = L_.MOTYWY[motyw()];
    var jednostronna = stan.tryb === "punktualnosc";
    document.getElementById("leg-pasek").style.background = jednostronna
      ? "linear-gradient(90deg," + P.srodek + "," + P.wolniej + ")"
      : "linear-gradient(90deg," + P.szybciej + "," + P.srodek + "," + P.wolniej + ")";
    document.getElementById("leg-lewa").textContent = LEGENDA[stan.tryb][0];
    document.getElementById("leg-prawa").textContent = LEGENDA[stan.tryb][1];
    document.querySelector(".legenda .brak i").style.background =
      "repeating-linear-gradient(90deg," + P.brak + " 0 4px,transparent 4px 8px)";
    document.getElementById("leg-obrys").hidden = stan.tryb !== "rozklad";
    document.querySelector(".legenda .obrys i").style.background =
      "linear-gradient(90deg," + P.szybciej + " 50%," + P.wolniej + " 50%)";
  }

  /* Fragmenty potwierdzone w H3 w pasmie biezacej godziny: poswiata w kolorze
     kierunku fragmentu pod jego odcinkami (osobna warstwa ponizej odcinkow).
     Odcinek w granicach +-60 s moze lezec w potwierdzonym fragmencie - wtedy
     poswiata mowi, ze odchylenie narasta na calym ciagu. */
  function rysujObrysy(m) {
    obrysy.clearLayers();
    var p = L_.pasmoGodziny(stan.godz);
    if (stan.tryb !== "rozklad" || p < 0 || !dane.rozklad) return;
    var idx = {};
    warstwy.forEach(function (w) { idx[w.odc.a + "|" + w.odc.b + "|" + w.odc.t] = w; });
    dane.rozklad.fragmenty.forEach(function (f) {
      if (f.p !== p || !L_.pasujeTyp(f, stan.typ)) return;
      for (var i = 0; i + 1 < f.s.length; i++) {
        var w = idx[f.s[i] + "|" + f.s[i + 1] + "|" + f.t];
        if (w) L.polyline(w.odc.g, { pane: "obrys", weight: 9, opacity: 0.25, lineCap: "round",
                                     color: f.e > 0 ? L_.MOTYWY[m].wolniej : L_.MOTYWY[m].szybciej,
                                     interactive: false }).addTo(obrysy);
      }
    });
  }

  function odswiez() {
    var m = motyw();
    warstwy.forEach(function (w) {
      var o = w.odc, widoczny = L_.pasujeTyp(o, stan.typ);
      var v = L_.wartosc(o, stan.godz, stan.tryb);
      if (!widoczny) { w.linia.setStyle({ opacity: 0, interactive: false }); return; }
      // rozklad: |efekt| < 60 s to zapis w pelnych minutach, nie kalibracja - stonowany
      var stonowany = stan.tryb === "rozklad" && L_.wGranicachZaokraglenia(v);
      w.linia.setStyle({
        color: L_.kolor(v, stan.tryb, m), interactive: true,
        weight: v === null ? 2 : (w === stan.wybrany ? 6 : stonowany ? 2.5 : 3.5),
        opacity: v === null ? 0.8 : stonowany ? 0.55 : 0.95,
        dashArray: v === null ? "3 5" : null      // brak danych: wzor, nie tylko odcien
      });
      if (v !== null) w.linia.bringToFront();
    });
    rysujObrysy(m);
    szczegoly();
    var p = L_.pasmoGodziny(stan.godz), doba = stan.godz === L_.DOBA;
    document.getElementById("godz-etykieta").textContent = L_.fmtGodz(stan.godz) +
      (stan.tryb === "rozklad" ? (doba ? " (wszystkie linie razem)" : p < 0 ? " (poza pasmami)"
                                 : " → pasmo " + L_.fmtPasmo(p)) : "");
    document.getElementById("tab-godz").textContent = stan.tryb === "rozklad" && p >= 0
      ? "pasmo " + L_.fmtPasmo(p) : L_.fmtGodz(stan.godz);
    legenda();
    tabela();
    tabelaKal();
    if (stan.wybrany) profil(stan.wybrany.odc);
  }

  /* --- kalibracja: ranking par i schody (liczby z kalibracja.py) -------- */
  function pokazNaMapie(w) {
    wybierz(w);
    mapa.fitBounds(w.linia.getBounds(), { maxZoom: 16, padding: [60, 60] });
    document.getElementById("mapa").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function tabelaKal() {
    var k = dane.kalibracja, tb = document.getElementById("k-tab"), m = motyw();
    document.getElementById("kalibracja").hidden = !k;
    if (!k) return;
    document.getElementById("k-wniosek").textContent = L_.podsumowaniePar(k.pary, stan.typ);
    var lista = L_.rankingPar(k.pary, document.getElementById("k-kierunek").value, stan.typ,
                              document.getElementById("k-istotne").value === "1", 15);
    tb.innerHTML = "";
    lista.forEach(function (p) {
      var tr = document.createElement("tr");
      var w = warstwy.find(function (x) { return x.odc.a === p.a && x.odc.b === p.b && x.odc.t === p.t; });
      tr.innerHTML = "<td><span class='kropka' style='background:" + L_.kolor(p.d, "roznica", m) +
        "'></span>" + L_.nazwa(p, dane.przystanki) + "</td><td>" + L_.TYPY[p.t] + "</td>" +
        "<td class='l'>" + Math.round(p.s) + " s</td><td class='l'>" + Math.round(p.o) + " s</td>" +
        "<td class='l'>" + L_.fmtRoznica(p.d) + " ± " + Math.round(p.se) + "</td>" +
        "<td class='l'>" + Math.round(p.pct) + "%</td><td class='l'>" + p.n + "</td>";
      if (w) tr.addEventListener("click", function () { pokazNaMapie(w); });
      else tr.style.cursor = "default";
      tb.appendChild(tr);
    });
    if (!lista.length) tb.innerHTML = "<tr><td colspan='7'>Brak par w tym wyborze.</td></tr>";
  }

  function schodyWykres() {
    var k = dane.kalibracja;
    document.getElementById("schody").hidden = !k || !k.schody.length;
    if (!k || !k.schody.length) return;
    var S = k.schody, sk = L_.skalaSchodow(S, 1600), svg = document.getElementById("schody-wykres");
    var W = 520, H = 260, lewo = 48, prawo = 12, gora = 12, dol = 32;
    var px = function (v) { return lewo + Math.min(v, sk.xmax) / sk.xmax * (W - lewo - prawo); };
    var py = function (v) { return H - dol - v / sk.ymax * (H - gora - dol); };
    var s = "", v, rozk = "", pom = "", kropki = "";
    for (v = 0; v <= sk.ymax; v += 60) {
      s += "<line x1='" + lewo + "' x2='" + (W - prawo) + "' y1='" + py(v) + "' y2='" + py(v) +
           "' stroke='currentColor' opacity='0.15'/><text x='" + (lewo - 6) + "' y='" + (py(v) + 3) +
           "' text-anchor='end'>" + v + " s</text>";
    }
    [0, 400, 800, 1200].forEach(function (x) {
      s += "<text x='" + px(x) + "' y='" + (H - dol + 14) + "' text-anchor='middle'>" + x + "</text>";
    });
    s += "<text x='" + px(sk.xmax) + "' y='" + (H - dol + 14) + "' text-anchor='end'>" + sk.xmax + "+ m</text>";
    S.forEach(function (b, i) {
      var sr = px((b.lo + Math.min(b.hi, sk.xmax)) / 2);
      rozk += (i ? "L" : "M") + px(b.lo) + " " + py(b.s) + " L" + px(b.hi) + " " + py(b.s) + " ";
      pom += (i ? "L" : "M") + sr + " " + py(b.o) + " ";
      kropki += "<circle cx='" + sr + "' cy='" + py(b.o) + "' r='3' style='fill:var(--akcent)'><title>" +
                b.lo + "–" + b.hi + " m: pomiar " + Math.round(b.o) + " s, rozkład " + Math.round(b.s) +
                " s, " + b.par + " par</title></circle>";
    });
    s += "<path d='" + rozk + "' fill='none' stroke='currentColor' stroke-width='2' stroke-dasharray='5 3' opacity='0.7'/>" +
         "<path d='" + pom + "' fill='none' style='stroke:var(--akcent)' stroke-width='2' stroke-linejoin='round'/>" + kropki +
         "<text x='" + (lewo + 8) + "' y='" + (gora + 12) + "'>— — rozkład (schodki)</text>" +
         "<text x='" + (lewo + 8) + "' y='" + (gora + 26) + "' style='fill:var(--akcent)'>—●— pomiar (mediana)</text>";
    svg.style.color = getComputedStyle(document.body).color;
    svg.innerHTML = s;
    document.getElementById("s-min-n").textContent = k.min_n_schody;
    document.getElementById("schody-tab").innerHTML = S.map(function (b) {
      return "<tr><td>" + b.lo + "–" + b.hi + " m</td><td class='l'>" + b.par + "</td><td class='l'>" +
             Math.round(b.o) + " s</td><td class='l'>" + Math.round(b.s) + " s</td><td class='l'>" +
             L_.fmtRoznica(b.o - b.s) + "</td></tr>";
    }).join("");
  }

  function tabela() {
    var tb = document.getElementById("tab"), m = motyw();
    var zOpozn = L_.TRYBY[stan.tryb].zrodlo === "o", zRozkl = stan.tryb === "rozklad";
    var rDoba = zRozkl && stan.godz === L_.DOBA;
    document.getElementById("tab-tytul").textContent = stan.tryb === "punktualnosc"
      ? "Odcinki z najniższą punktualnością" : zOpozn
      ? "Największe opóźnienia" : zRozkl ? "Odcinki najdalej od rozkładu"
      : "Najbardziej wydłużone odcinki";
    document.getElementById("tab-glowa").innerHTML = rDoba
      ? "<tr><th>Odcinek</th><th>Pojazd</th><th class='l'>Pomiar</th><th class='l'>Rozkład</th><th class='l'>Różnica ± błąd</th><th class='l'>W rozkładzie</th><th class='l'>Przejazdów</th></tr>"
      : zRozkl
      ? "<tr><th>Odcinek</th><th>Pojazd</th><th>Linia</th><th class='l'>Pomiar</th><th class='l'>Rozkład</th><th class='l'>Efekt [95%]</th><th class='l'>Dób</th></tr>"
      : zOpozn
      ? "<tr><th>Odcinek (przyjazd na drugi przystanek)</th><th>Pojazd</th><th class='l'>Mediana opóźnienia</th><th class='l'>Punktualnie</th><th class='l'>Przyjazdów</th></tr>"
      : "<tr><th>Odcinek</th><th>Pojazd</th><th class='l'>W tej godzinie</th><th class='l'>Cała doba</th><th class='l'>Zmiana</th><th class='l'>Przejazdów</th></tr>";
    tb.innerHTML = "";
    L_.ranking(dane.odcinki, stan.godz, stan.typ, stan.tryb, 15).forEach(function (o) {
      var c = L_.komorka(o, stan.godz, stan.tryb), tr = document.createElement("tr");
      var v = L_.wartosc(o, stan.godz, stan.tryb);
      var glowa = "<td><span class='kropka' style='background:" + L_.kolor(v, stan.tryb, m) +
                  "'></span>" + L_.nazwa(o, dane.przystanki) + "</td><td>" + L_.TYPY[o.t] + "</td>";
      var x = zRozkl ? c[0] : null;
      tr.innerHTML = glowa + (rDoba
        ? "<td class='l'>" + Math.round(x.o) + " s</td><td class='l'>" + Math.round(x.s) +
          " s</td><td class='l'>" + L_.fmtRoznica(x.d) + " ± " + Math.round(x.se) +
          "</td><td class='l'>" + Math.round(x.pct) + "%</td><td class='l'>" + x.n + "</td>"
        : zRozkl
        ? "<td>" + x[0] + (c.length > 1 ? " <span class='drobny'>+" + (c.length - 1) + "</span>" : "") +
          "</td><td class='l'>" + Math.round(x[5]) + " s</td><td class='l'>" + Math.round(x[6]) +
          " s</td><td class='l'>" + L_.fmtRoznica(x[2]) + " <span class='drobny'>" +
          L_.fmtPrzedzial(x[3], x[4]) + "</span></td><td class='l'>" + x[1] + "</td>"
        : zOpozn
        ? "<td class='l'>" + L_.fmtOpozn(c[1]) + "</td><td class='l'>" + L_.fmtProc(c[2]) +
          "</td><td class='l'>" + c[0] + "</td>"
        : "<td class='l'>" + Math.round(c[1]) + " s</td><td class='l'>" + Math.round(o.d[1]) +
          " s</td><td class='l'>" + L_.fmtWartosc(v, stan.tryb) + "</td><td class='l'>" + c[0] + "</td>");
      tr.addEventListener("click", function () {
        var w = warstwy.find(function (x) { return x.odc === o; });
        wybierz(w);
        mapa.fitBounds(w.linia.getBounds(), { maxZoom: 16, padding: [60, 60] });
        document.getElementById("mapa").scrollIntoView({ behavior: "smooth", block: "center" });
      });
      tb.appendChild(tr);
    });
  }

  function profil(o) {
    var svg = document.getElementById("profil"), m = motyw();
    var zOpozn = L_.TRYBY[stan.tryb].zrodlo === "o";
    var W = 320, H = 160, lewo = 34, dol = 18, gora = 8, szer = (W - lewo) / 24;
    var s = "", y;
    document.getElementById("profil-linia-etyk").hidden = stan.tryb !== "rozklad";
    if (stan.tryb === "rozklad") { profilRozkladu(o, svg, m); return; }
    if (zOpozn) {
      // slupki od zera: opoznienie moze byc ujemne
      var wart = Object.keys(o.o || {}).map(function (h) { return o.o[h][1]; });
      var lo = Math.min(0, Math.min.apply(null, wart.concat([0]))) * 1.1;
      var hi = Math.max(180, Math.max.apply(null, wart.concat([0]))) * 1.1;
      y = function (v) { return gora + (H - dol - gora) * (hi - v) / (hi - lo); };
      for (var h = 0; h < 24; h++) {
        var c = (o.o || {})[String(h)];
        if (!c) continue;
        var v = stan.tryb === "punktualnosc" ? c[2] : c[1];
        var y0 = y(0), y1 = y(c[1]);
        s += "<rect x='" + (lewo + h * szer + 1) + "' y='" + Math.min(y0, y1) + "' width='" + (szer - 2) +
             "' height='" + Math.max(1, Math.abs(y1 - y0)) + "' rx='2' fill='" + L_.kolor(v, stan.tryb, m) + "'" +
             (h === stan.godz ? " stroke='currentColor' stroke-width='1.5'" : "") + "><title>" +
             L_.fmtGodz(h) + ": " + L_.fmtOpozn(c[1]) + ", punktualnie " + L_.fmtProc(c[2]) +
             ", n=" + c[0] + "</title></rect>";
      }
      [[0, "0"], [180, "3 min"]].forEach(function (p) {
        s += "<line x1='" + lewo + "' x2='" + W + "' y1='" + y(p[0]) + "' y2='" + y(p[0]) +
             "' stroke='currentColor' stroke-dasharray='" + (p[0] ? "4 3" : "0") + "' opacity='0.5'/>" +
             "<text x='" + (lewo - 4) + "' y='" + (y(p[0]) + 3) + "' text-anchor='end'>" + p[1] + "</text>";
      });
    } else {
      var godziny = Object.keys(o.h).map(Number);
      var maks = Math.max(o.d[1], Math.max.apply(null, godziny.map(function (h) { return o.h[h][1]; }))) * 1.1;
      y = function (v) { return gora + (H - dol - gora) * (1 - v / maks); };
      for (var g = 0; g < 24; g++) {
        var k = o.h[String(g)];
        if (!k) continue;
        var w = stan.tryb === "iloraz" ? k[2] : k[1] - o.d[1];
        s += "<rect x='" + (lewo + g * szer + 1) + "' y='" + y(k[1]) + "' width='" + (szer - 2) +
             "' height='" + (H - dol - y(k[1])) + "' rx='2' fill='" + L_.kolor(w, stan.tryb, m) + "'" +
             (g === stan.godz ? " stroke='currentColor' stroke-width='1.5'" : "") +
             "><title>" + L_.fmtGodz(g) + ": " + Math.round(k[1]) + " s, n=" + k[0] + "</title></rect>";
      }
      s += "<line x1='" + lewo + "' x2='" + W + "' y1='" + y(o.d[1]) + "' y2='" + y(o.d[1]) +
           "' stroke='currentColor' stroke-dasharray='4 3' opacity='0.7'/>";
      [0, Math.round(maks / 2), Math.round(maks)].forEach(function (v) {
        s += "<text x='" + (lewo - 4) + "' y='" + (y(v) + 3) + "' text-anchor='end'>" + v + " s</text>";
      });
    }
    [0, 6, 12, 18].forEach(function (h) {
      s += "<text x='" + (lewo + h * szer + szer / 2) + "' y='" + (H - 4) + "' text-anchor='middle'>" + h + "</text>";
    });
    svg.style.color = getComputedStyle(document.body).color;
    svg.innerHTML = s;
    document.getElementById("panel-tytul").textContent = L_.nazwa(o, dane.przystanki) + " (" + L_.TYPY[o.t] + ")";
    document.getElementById("panel-opis").textContent = zOpozn
      ? "Mediana opóźnienia wg godziny planowej; przerywana — 3 min."
      : "Mediana czasu przejazdu wg godziny; przerywana — cała doba (" + Math.round(o.d[1]) + " s).";
  }

  /* Profil trybu "rozklad": efekt linii w kazdym pasmie z przedzialem 95%,
     linie przerywane - granica zaokraglenia +-60 s. Linia: najdalej od zera
     w pasmie biezacej godziny (albo pierwsza z danymi). */
  function profilRozkladu(o, svg, m) {
    var r = o.r || {}, pasma = dane.rozklad ? dane.rozklad.pasma : [], prog = dane.rozklad ? dane.rozklad.prog_s : 60;
    var p0 = L_.pasmoGodziny(stan.godz), linie = L_.linieOdcinka(r);
    var linia = linie.indexOf(stan.liniaProfilu) >= 0 ? stan.liniaProfilu : L_.liniaProfilu(r, p0);
    var wyb = document.getElementById("profil-linia");
    wyb.innerHTML = linie.map(function (l) {
      return "<option" + (l === linia ? " selected" : "") + ">" + l + "</option>";
    }).join("");
    document.getElementById("profil-linia-etyk").hidden = linie.length < 2;
    var W = 320, H = 160, lewo = 40, dol = 18, gora = 8, szer = (W - lewo) / Math.max(1, pasma.length);
    var kom = pasma.map(function (_, i) {
      return (r[String(i)] || []).filter(function (x) { return x[0] === linia; })[0] || null;
    });
    var wart = [prog, -prog];
    kom.forEach(function (x) { if (x) wart.push(x[3] === null ? x[2] : x[3], x[4] === null ? x[2] : x[4]); });
    var lo = Math.min.apply(null, wart) * 1.15, hi = Math.max.apply(null, wart) * 1.15;
    var y = function (v) { return gora + (H - dol - gora) * (hi - v) / (hi - lo); };
    var s = "";
    kom.forEach(function (x, i) {
      var cx = lewo + i * szer;
      s += "<text x='" + (cx + szer / 2) + "' y='" + (H - 4) + "' text-anchor='middle'>" +
           String(pasma[i][0]).padStart(2, "0") + "–" + String(pasma[i][1]).padStart(2, "0") + "</text>";
      if (!x) return;
      var y0 = y(0), y1 = y(x[2]), ston = L_.wGranicachZaokraglenia(x[2]);
      s += "<rect x='" + (cx + 6) + "' y='" + Math.min(y0, y1) + "' width='" + (szer - 12) +
           "' height='" + Math.max(1, Math.abs(y1 - y0)) + "' rx='2' fill='" + L_.kolor(x[2], "rozklad", m) +
           "' opacity='" + (ston ? 0.55 : 1) + "'" + (i === p0 ? " stroke='currentColor' stroke-width='1.5'" : "") +
           "><title>" + L_.fmtPasmo(i) + ": efekt " + L_.fmtRoznica(x[2]) + " " + L_.fmtPrzedzial(x[3], x[4]) +
           ", pomiar " + Math.round(x[5]) + " s, rozkład " + Math.round(x[6]) + " s, " + x[1] + " dób</title></rect>";
      if (x[3] !== null && x[4] !== null) {
        s += "<line x1='" + (cx + szer / 2) + "' x2='" + (cx + szer / 2) + "' y1='" + y(x[3]) + "' y2='" + y(x[4]) +
             "' stroke='currentColor' stroke-width='1.2'/>";
      }
    });
    [[0, "0", "0"], [prog, "+" + prog + " s", "4 3"], [-prog, "−" + prog + " s", "4 3"]].forEach(function (q) {
      s += "<line x1='" + lewo + "' x2='" + W + "' y1='" + y(q[0]) + "' y2='" + y(q[0]) +
           "' stroke='currentColor' stroke-dasharray='" + q[2] + "' opacity='0.5'/>" +
           "<text x='" + (lewo - 4) + "' y='" + (y(q[0]) + 3) + "' text-anchor='end'>" + q[1] + "</text>";
    });
    svg.style.color = getComputedStyle(document.body).color;
    svg.innerHTML = s;
    document.getElementById("panel-tytul").textContent = L_.nazwa(o, dane.przystanki) + " (" + L_.TYPY[o.t] + ")";
    document.getElementById("panel-opis").textContent = linia === null
      ? "Za mało dób z przejazdami w każdym paśmie."
      : (stan.godz === L_.DOBA
          ? "Wykres: tylko linia " + linia + " w pasmach dnia (puste pasmo — linia nieoceniona); " +
            "liczby wyżej — wszystkie linie razem, cała doba. "
          : "Wykres: linia " + linia + " w pasmach dnia (puste pasmo — linia nieoceniona). ") +
        "Kreska — przedział 95%, przerywane — ±" + prog + " s.";
  }

  /* Panel: pelny opis wybranego odcinka (tooltip ma tylko jedna liczbe),
     bez wyboru - sama podpowiedz. */
  function szczegoly() {
    var w = stan.wybrany, el = document.getElementById("panel-szczegoly");
    document.getElementById("panel").classList.toggle("pusty", !w);
    if (!w) {
      document.getElementById("panel-tytul").textContent = TYTUL_PANELU;
      document.getElementById("panel-opis").textContent = "";
      document.getElementById("profil").innerHTML = "";
      el.textContent = "";
      return;
    }
    var fr = dane.rozklad && dane.rozklad.fragmenty;
    document.getElementById("panel-wniosek").textContent =
      L_.wniosek(w.odc, stan.godz, dane.przystanki, stan.tryb, fr);
    // szczegoly tylko w trybie "rozklad" - w pozostalych wniosek ma wszystkie liczby
    document.getElementById("panel-wiecej").hidden = stan.tryb !== "rozklad";
    var t = L_.opis(w.odc, stan.godz, dane.przystanki, stan.tryb, fr);
    el.textContent = t.slice(t.indexOf("\n") + 1);
  }

  function wybierz(w) {
    if (w !== stan.wybrany) stan.liniaProfilu = null;
    stan.wybrany = w;
    odswiez();
  }

  /* --- punktualnosc ---------------------------------------------------- */
  function wierszPunkt(r, etyk, P) {
    var tr = document.createElement("tr");
    if (r.s === "*") tr.className = "suma";
    var pr = function (k) { return 100 * r[k] / r.n; };
    tr.innerHTML = "<td>" + etyk + "</td><td><span class='slupek' title='przed / punktualnie / po'>" +
      "<i style='width:" + pr("przed") + "%;background:" + P.szybciej + "'></i>" +
      "<i style='width:" + pr("punkt") + "%;background:" + P.srodek + "'></i>" +
      "<i style='width:" + pr("po") + "%;background:" + P.wolniej + "'></i></span></td>" +
      "<td class='l'>" + Math.round(pr("punkt")) + "%</td><td class='l'>" + Math.round(pr("przed")) +
      "%</td><td class='l'>" + Math.round(pr("po")) + "%</td><td class='l'>" + L_.fmtOpozn(r.med) +
      "</td><td class='l'>" + L_.fmtOpozn(r.p90) + "</td><td class='l'>" + r.n.toLocaleString("pl-PL") + "</td>";
    return tr;
  }

  function cel(l, k) {
    var t = punkt.trasy[l] && punkt.trasy[l][k];
    return t ? "\u2192 " + t.cel : "kierunek " + k;
  }

  function ustawKierunki(linia) {
    var sel = document.getElementById("p-kierunek"), et = document.getElementById("p-kier-etyk");
    sel.innerHTML = "";
    var ks = Object.keys(punkt.trasy[linia] || {}).sort();
    ks.forEach(function (k) {
      var o = document.createElement("option"); o.value = k; o.textContent = cel(linia, k); sel.appendChild(o);
    });
    et.hidden = !linia || !ks.length;
  }

  function tabelaPunkt() {
    var P = L_.MOTYWY[motyw()];
    var przyst = document.getElementById("p-przystanek").value.trim();
    var linia = document.getElementById("p-linia").value;
    var kier = document.getElementById("p-kierunek").value;
    var znany = !przyst || punkt.przystanki.has(przyst);
    var wynik = znany ? L_.filtrPunkt(punkt, przyst, linia, kier) : { glowne: [], inne: [] };
    var widokLinii = linia && !przyst;
    document.getElementById("p-kol").textContent = widokLinii ? "Przystanek (kolejno\u015b\u0107 trasy)" : "Linia i kierunek";
    var perony = widokLinii ? L_.etykietyPeronow(punkt, linia, kier || Object.keys(punkt.trasy[linia] || {})[0], punkt.nazwy) : {};
    var etyk = function (r) {
      if (r.s === "*" && r.p === "*") return r.l + " " + cel(r.l, r.k) + (widokLinii ? " \u2014 ca\u0142a trasa" : "");
      if (r.s === "*") return "wszystkie linie";
      if (widokLinii) return perony[r.s] || r.p;
      return r.l + " " + cel(r.l, r.k);
    };
    var tb = document.getElementById("p-tab");
    tb.innerHTML = "";
    wynik.glowne.slice(0, 300).forEach(function (r) {
      var tr = wierszPunkt(r, etyk(r), P);
      if (!przyst && !linia) {
        tr.style.cursor = "pointer";
        tr.addEventListener("click", function () {
          document.getElementById("p-linia").value = r.l; ustawKierunki(r.l);
          document.getElementById("p-kierunek").value = r.k; tabelaPunkt();
        });
      }
      tb.appendChild(tr);
    });
    var blok = document.getElementById("p-inne-blok"), ti = document.getElementById("p-inne");
    ti.innerHTML = "";
    wynik.inne.forEach(function (r) { ti.appendChild(wierszPunkt(r, etyk(r), P)); });
    blok.hidden = !wynik.inne.length;
    document.getElementById("p-inne-tytul").textContent =
      "Poza g\u0142\u00f3wn\u0105 tras\u0105: " + wynik.inne.length + " (zjazdy, objazdy, kursy skr\u00f3cone)";
    document.getElementById("p-info").textContent = !znany
      ? "Nie znam przystanku \u201e" + przyst + "\u201d \u2014 wybierz z listy podpowiedzi."
      : !przyst && !linia ? "Kliknij wiersz, \u017ceby zobaczy\u0107 przystanki linii w tym kierunku." : "";
  }

  /* Dane punktualnosci okresu; wybrana linia, kierunek i przystanek zostaja,
     jesli sa w nowym okresie. */
  function pokazPunkt(p) {
    var sel = document.getElementById("p-linia"), kier = document.getElementById("p-kierunek");
    var linia = sel.value, k = kier.value;
    punkt = p;
    punkt.nazwy = {};
    p.wiersze.forEach(function (r) { if (r.s !== "*") punkt.nazwy[r.s] = r.p; });
    punkt.przystanki = new Set(p.wiersze.filter(function (r) { return r.p !== "*"; })
                                         .map(function (r) { return r.p; }));
    var lista = document.getElementById("p-lista");
    lista.innerHTML = "";
    Array.from(punkt.przystanki).sort(function (a, b) { return a.localeCompare(b, "pl"); })
      .forEach(function (n) { var o = document.createElement("option"); o.value = n; lista.appendChild(o); });
    var linie = Object.keys(p.trasy).sort(function (a, b) { return a.localeCompare(b, "pl", { numeric: true }); });
    sel.innerHTML = "<option value=''>wszystkie</option>";
    linie.forEach(function (l) { var o = document.createElement("option"); o.value = l; o.textContent = l; sel.appendChild(o); });
    sel.value = p.trasy[linia] ? linia : "";
    ustawKierunki(sel.value);
    if (sel.value && p.trasy[linia][k]) kier.value = k;
    document.getElementById("p-przed").textContent = Math.abs(p.meta.przed_s / 60) + " min";
    document.getElementById("p-po").textContent = p.meta.po_s / 60 + " min";
    tabelaPunkt();
  }

  (function podlaczPunkt() {
    var sel = document.getElementById("p-linia");
    sel.addEventListener("change", function () { ustawKierunki(sel.value); tabelaPunkt(); });
    document.getElementById("p-kierunek").addEventListener("change", tabelaPunkt);
    document.getElementById("p-przystanek").addEventListener("change", function () { if (punkt) tabelaPunkt(); });
    document.getElementById("p-przystanek").addEventListener("input", function (e) {
      if (punkt && (punkt.przystanki.has(e.target.value.trim()) || !e.target.value)) tabelaPunkt();
    });
    document.getElementById("p-wyczysc").addEventListener("click", function () {
      document.getElementById("p-przystanek").value = "";
      sel.value = ""; ustawKierunki("");
      if (punkt) tabelaPunkt();
    });
  })();

  /* --- start ------------------------------------------------------------- */
  function kluczOdc(o) { return o.a + "|" + o.b + "|" + o.t; }

  function inicjujMape() {
    // przyblizanie kolkiem dopiero po kliknieciu w mape - inaczej przewijanie
    // strony "wpada" w mape i ja przybliza
    mapa = L.map("mapa", { preferCanvas: true, zoomControl: true, maxZoom: 16,
                           scrollWheelZoom: false }).setView([52.405, 16.925], 13);
    mapa.on("click", function () { mapa.scrollWheelZoom.enable(); });
    mapa.on("mouseout", function () { mapa.scrollWheelZoom.disable(); });
    ustawPodklad();
    mapa.createPane("obrys").style.zIndex = 390;      // pod odcinkami (overlayPane: 400)
    obrysy = L.layerGroup().addTo(mapa);
  }

  /* Dane okresu na mapie: odcinki od nowa, widok mapy i filtry zostaja,
     wybrany odcinek - jesli jest w nowym okresie. */
  function pokazDane(d) {
    var klucz = stan.wybrany && kluczOdc(stan.wybrany.odc);
    dane = d;
    if (!mapa) inicjujMape();
    warstwy.forEach(function (w) { mapa.removeLayer(w.linia); });
    warstwy = [];
    L_.ustawRozklad(d.rozklad);
    L_.dolaczPary(d.odcinki, d.kalibracja && d.kalibracja.pary);
    var radio = document.querySelector("input[name=tryb][value=rozklad]");
    radio.disabled = !d.rozklad;
    if (!d.rozklad && radio.checked) {
      document.querySelector("input[name=tryb][value=korki]").checked = true; ustawTryb();
    }
    d.odcinki.forEach(function (o) {
      var linia = L.polyline(o.g, { offset: 2.5, lineCap: "round" }).addTo(mapa);
      var w = { odc: o, linia: linia };
      linia.bindTooltip(function () {
        return L_.opisKrotki(o, stan.godz, d.przystanki, stan.tryb, d.rozklad && d.rozklad.fragmenty);
      }, { sticky: true });
      // ponowne klikniecie wybranego odcinka zdejmuje wybor
      linia.on("click", function () { wybierz(stan.wybrany === w ? null : w); });
      warstwy.push(w);
    });
    stan.wybrany = klucz ? warstwy.find(function (w) { return kluczOdc(w.odc) === klucz; }) || null : null;
    if (!stan.wybrany) szczegoly();
    var dz = d.meta.doby, o = okresy.okresy.find(function (x) { return x.id === okres; });
    document.getElementById("meta").textContent = "Okres: " + L_.fmtOkres(o) + " (" + o.opis + "), " +
      dz.length + " dób roboczych: " + dz[0] + " – " + dz[dz.length - 1] +
      " · " + d.odcinki.length + " odcinków · wygenerowano " + d.meta.wygenerowano.replace("T", " ");
    document.getElementById("min-n").textContent = d.meta.min_n;
    odswiez();
    schodyWykres();
  }

  /* --- okresy (data/okresy.json): przelacznik wrzesien / listopad -------- */
  function wczytajJson(f) {
    return fetch("data/" + f, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(f + ": " + r.status);
      return r.json();
    });
  }

  function zaladujOkres(id) {
    var nr = ++zadanie;                      // szybkie przelaczanie: liczy sie ostatni wybor
    document.getElementById("okres").setAttribute("aria-busy", "true");
    Promise.all([wczytajJson("korki-" + id + ".json"), wczytajJson("punktualnosc-" + id + ".json")])
      .then(function (wynik) {
        if (nr !== zadanie) return;
        okres = id;
        var u = new URL(window.location.href);
        u.searchParams.set("okres", id);
        window.history.replaceState(null, "", u);
        pokazDane(wynik[0]);
        pokazPunkt(wynik[1]);
        document.getElementById("okres").removeAttribute("aria-busy");
      }).catch(blad);
  }

  function startOkresy(lista) {
    okresy = lista;
    var pole = document.getElementById("okres");
    var id = L_.wybierzOkres(lista, new URLSearchParams(window.location.search).get("okres"));
    lista.okresy.forEach(function (o) {
      var et = document.createElement("label"), r = document.createElement("input");
      r.type = "radio"; r.name = "okres"; r.value = o.id; r.checked = o.id === id;
      r.addEventListener("change", function () { zaladujOkres(o.id); });
      et.title = L_.opisOkresu(o);
      et.appendChild(r);
      et.appendChild(document.createTextNode(" " + L_.fmtOkres(o)));
      pole.appendChild(et);
    });
    pole.hidden = lista.okresy.length < 2;
    zaladujOkres(id);
  }

  /* Godzina albo cala doba. Korki to godzina wobec calej doby - dla calej
     doby nie maja sensu, wiec sa wtedy wylaczone (zaznaczone - przejscie na
     rozklad, powrot po odznaczeniu). */
  var korkiPrzedDoba = false;
  function ustawGodz() {
    var doba = document.getElementById("godz-doba").checked, suwak = document.getElementById("godz");
    suwak.disabled = doba;
    stan.godz = doba ? L_.DOBA : Number(suwak.value);
    var korki = document.querySelector("input[name=tryb][value=korki]");
    korki.disabled = doba;
    document.getElementById("korki-jedn").disabled = doba;
    document.getElementById("korki-etyk").title = doba
      ? "Korki porównują godzinę z całą dobą — wybierz godzinę" : "";
    if (doba && korki.checked) {
      korkiPrzedDoba = true;
      document.querySelector("input[name=tryb][value=rozklad]").checked = true;
    } else if (!doba && korkiPrzedDoba) {
      korkiPrzedDoba = false;
      if (document.querySelector("input[name=tryb][value=rozklad]").checked) korki.checked = true;
    }
    ustawTryb();
  }
  document.getElementById("godz").addEventListener("input", ustawGodz);
  document.getElementById("godz-doba").addEventListener("change", ustawGodz);
  document.getElementById("profil-linia").addEventListener("change", function (e) {
    stan.liniaProfilu = e.target.value;
    if (stan.wybrany) profil(stan.wybrany.odc);
  });
  // dymek "Miara" na dotyk: klik przelacza, klik poza nim zamyka
  var info = document.querySelector(".info");
  info.querySelector("button").addEventListener("click", function (e) {
    e.stopPropagation(); info.classList.toggle("otwarte");
  });
  document.addEventListener("click", function () { info.classList.remove("otwarte"); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { info.classList.remove("otwarte"); info.querySelector("button").blur(); }
  });
  document.querySelectorAll("input[name=typ]").forEach(function (r) {
    r.addEventListener("change", function (e) { stan.typ = e.target.value; odswiez(); });
  });
  // "korki" ma dwie jednostki (iloraz, roznica) - wybor w liscie obok
  function ustawTryb() {
    var r = document.querySelector("input[name=tryb]:checked").value;
    stan.tryb = r === "korki" ? document.getElementById("korki-jedn").value : r;
    if (dane) odswiez();
  }
  document.querySelectorAll("input[name=tryb]").forEach(function (r) {
    r.addEventListener("change", function () { korkiPrzedDoba = false; ustawTryb(); });
  });
  document.getElementById("korki-jedn").addEventListener("change", function () {
    document.querySelector("input[name=tryb][value=korki]").checked = true; ustawTryb();
  });
  ["k-kierunek", "k-istotne"].forEach(function (id) {
    document.getElementById(id).addEventListener("change", function () { if (dane) tabelaKal(); });
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () {
    ustawPodklad(); odswiez(); if (punkt) tabelaPunkt();
  });

  function blad(e) {
    document.getElementById("meta").textContent = "Błąd wczytywania danych: " + e;
  }
  wczytajJson("okresy.json").then(startOkresy).catch(blad);
})();
