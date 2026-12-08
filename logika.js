/*
 * logika.js - czyste funkcje strony (bez DOM), testowane w Node
 * (tests/test_web.py). Strona NIE liczy miar: mediany, ilorazy i udzialy
 * przychodza gotowe z web/korki.py, web/opoznienia.py i kalibracja.py (D-036).
 * Tu tylko wybor, kolor, sortowanie i tekst.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Logika = factory();
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Miary mapy. zrodlo: "h" - czas przejazdu odcinka (wg godziny przejazdu),
  // "o" - opoznienie przy przyjezdzie na koniec odcinka (wg godziny PLANOWEJ),
  // "r" - efekt odchylenia od rozkladu (H3: linia x odcinek x pasmo, D-056);
  //       komorka to lista linii [linia, n_dob, efekt, lo, hi, S, C],
  //       najdalej od zera pierwsza - wg niej kolor.
  // Nasycenie koloru:
  //   iloraz      - symetrycznie w logarytmie: x1,5 i /1,5 to ta sama odleglosc
  //   roznica     - +-60 s liniowo
  //   opoznienie  - na granicach punktualnosci D-037: -60 s i +180 s, wiec
  //                 kolor pelny = juz niepunktualnie
  //   punktualnosc - 100% neutralnie, pelna czerwien przy 50%
  //   rozklad     - +-120 s liniowo: najwyzszy prog wrazliwosci H3 (60/90/120 s),
  //                 a ponizej granicy zaokraglenia 60 s kolor jest najwyzej
  //                 w polowie drogi od szarosci
  var TRYBY = {
    iloraz: { zrodlo: "h", indeks: 2 },
    roznica: { zrodlo: "h", indeks: 1 },
    opoznienie: { zrodlo: "o", indeks: 1 },
    punktualnosc: { zrodlo: "o", indeks: 2 },
    rozklad: { zrodlo: "r", indeks: 2 }
  };
  var NASYCENIE = { iloraz: Math.log2(1.5), roznica: 60, przed: 60, po: 180, punkt: 0.5,
                    rozklad: 120 };

  // Pasma H3 i granica zaokraglenia przychodza z danymi (kalibracja.PASMA,
  // PROG_FRAGMENTU_S) - ustawiane po wczytaniu danych okresu; okres ("ix" /
  // "xi") mowi, z ktorego okresu efekt fragmentu H3 idzie na pierwsze miejsce.
  var ROZKLAD = { pasma: [], prog: 60, okres: "ix" };
  function ustawRozklad(r) {
    ROZKLAD = { pasma: r ? r.pasma : [], prog: r ? r.prog_s : 60,
                okres: (r && r.okres) || "ix" };
  }
  /* Godzina -> indeks pasma albo -1 (noc i godziny poza pasmami). */
  function pasmoGodziny(godz) {
    for (var i = 0; i < ROZKLAD.pasma.length; i++) {
      if (godz >= ROZKLAD.pasma[i][0] && godz <= ROZKLAD.pasma[i][1]) return i;
    }
    return -1;
  }
  /* Efekt w granicach, ktore moze dac zapis rozkladu w pelnych minutach
     (MATH.md par. 2): |efekt| < 60 s - na mapie stonowany. */
  function wGranicachZaokraglenia(v) {
    return v !== null && v !== undefined && Math.abs(v) < ROZKLAD.prog;
  }

  // Para rozbiezna palety (dataviz): niebieski <-> czerwony, szary srodek;
  // brak danych - jasnoszary, na mapie przerywany (odroznia sie od srodka
  // wzorem, nie tylko odcieniem).
  // Srodek ciemniejszy niz szarosc tla wykresu - na mapie siec w normie ma
  // byc widoczna, ale cofnieta.
  var MOTYWY = {
    jasny: { szybciej: "#2a78d6", srodek: "#b9b8b3", wolniej: "#e34948", brak: "#d9d8d4" },
    ciemny: { szybciej: "#3987e5", srodek: "#6b6a65", wolniej: "#e66767", brak: "#3a3a37" }
  };

  function hexNaRgb(h) {
    var n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbNaHex(c) {
    return "#" + c.map(function (v) {
      return Math.round(v).toString(16).padStart(2, "0");
    }).join("");
  }
  function mieszaj(a, b, t) {
    var x = hexNaRgb(a), y = hexNaRgb(b);
    return rgbNaHex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * t; }));
  }
  function obetnij(x) { return Math.max(-1, Math.min(1, x)); }

  /* Pozycja na skali w [-1, 1]; ujemna = lepiej niz zwykle / przed czasem. */
  function pozycja(v, tryb) {
    switch (tryb) {
      case "iloraz": return obetnij(Math.log2(v) / NASYCENIE.iloraz);
      case "roznica": return obetnij(v / NASYCENIE.roznica);
      case "opoznienie": return obetnij(v < 0 ? v / NASYCENIE.przed : v / NASYCENIE.po);
      case "punktualnosc": return obetnij((1 - v) / NASYCENIE.punkt);
      case "rozklad": return obetnij(v / NASYCENIE.rozklad);
    }
    throw new Error("nieznana miara: " + tryb);
  }

  function kolor(v, tryb, motyw) {
    var P = MOTYWY[motyw || "jasny"];
    if (v === null || v === undefined || isNaN(v)) return P.brak;
    var t = pozycja(v, tryb);
    return t < 0 ? mieszaj(P.srodek, P.szybciej, -t) : mieszaj(P.srodek, P.wolniej, t);
  }

  /* "Cala doba" zamiast godziny (stan strony godz = DOBA):
       - opoznienie, punktualnosc: pole "od" odcinka (web/opoznienia.py,
         agregat_odcinki_doba - mediana ze wszystkich przyjazdow);
       - rozklad: para przystankow z rankingu kalibracji (wszystkie godziny
         i linie razem, kalibracja.ranking_par), dolaczona do odcinka jako
         "rd" (dolaczPary) - komorka [para];
       - korki: brak - korek to godzina wobec calej doby. */
  var DOBA = "doba";
  function dolaczPary(odcinki, pary) {
    var idx = {};
    (pary || []).forEach(function (p) { idx[p.a + "|" + p.b + "|" + p.t] = p; });
    odcinki.forEach(function (o) { o.rd = idx[o.a + "|" + o.b + "|" + o.t] || null; });
  }

  function komorka(odc, godz, tryb) {
    if (godz === DOBA) {
      var zd = TRYBY[tryb].zrodlo;
      return zd === "o" ? odc.od || null : zd === "r" && odc.rd ? [odc.rd] : null;
    }
    var zr = odc[TRYBY[tryb].zrodlo];
    var k = tryb === "rozklad" ? pasmoGodziny(godz) : godz;
    return (zr && zr[String(k)]) || null;
  }

  /* Wartosc miary; null, gdy komorka ma za malo przejazdow (pominieta w danych). */
  function wartosc(odc, godz, tryb) {
    var c = komorka(odc, godz, tryb);
    if (!c) return null;
    if (tryb === "roznica") return c[1] - odc.d[1];
    if (tryb === "rozklad") return godz === DOBA ? c[0].d : c[0][2];
    return c[TRYBY[tryb].indeks];
  }

  function pasujeTyp(odc, typ) {
    return typ === "wszystkie" || String(odc.t) === String(typ);
  }

  /* Najgorsze odcinki w godzinie: najwieksze wydluzenie/opoznienie,
     najnizsza punktualnosc; rozklad - najdalej od zera w obie strony. */
  function ranking(odcinki, godz, typ, tryb, ile) {
    var znak = tryb === "punktualnosc" ? 1 : -1;
    var miara = tryb === "rozklad"
      ? function (o) { return Math.abs(wartosc(o, godz, tryb)); }
      : function (o) { return wartosc(o, godz, tryb); };
    return odcinki
      .filter(function (o) { return pasujeTyp(o, typ) && wartosc(o, godz, tryb) !== null; })
      .sort(function (a, b) { return znak * (miara(a) - miara(b)); })
      .slice(0, ile || 15);
  }

  /* Linie odcinka w trybie "rozklad" (r = pole "r": pasmo -> [[linia, n_dob,
     efekt, ...], ...]) w kolejnosci dla wykresu w panelu: najpierw ocenione
     w najwiekszej liczbie pasm, potem wiecej dob, potem dalej od zera.
     08.12: przy "calej dobie" wykres bral najgorsza linie pierwszego pasma -
     np. linie 12 ocenianej tylko w 05-06 na odcinku z 3 tys. przejazdow. */
  function linieOdcinka(r) {
    var s = {};
    Object.keys(r || {}).forEach(function (p) {
      r[p].forEach(function (x) {
        var a = s[x[0]] || (s[x[0]] = { linia: x[0], pasm: 0, dob: 0, maks: 0 });
        a.pasm += 1; a.dob += x[1]; a.maks = Math.max(a.maks, Math.abs(x[2] || 0));
      });
    });
    return Object.keys(s).map(function (k) { return s[k]; }).sort(function (a, b) {
      return b.pasm - a.pasm || b.dob - a.dob || b.maks - a.maks ||
        a.linia.localeCompare(b.linia, "pl", { numeric: true });
    }).map(function (a) { return a.linia; });
  }
  /* Linia na wykresie: w pasmie biezacej godziny - linia najdalej od zera
     (ta, wg ktorej odcinek ma kolor); poza pasmami i dla calej doby -
     pierwsza z linieOdcinka. */
  function liniaProfilu(r, pasmo) {
    if (r && r[String(pasmo)]) return r[String(pasmo)][0][0];
    return linieOdcinka(r)[0] || null;
  }

  /* Fragmenty potwierdzone w H3, ktore przechodza przez odcinek (a -> b jako
     kolejne przystanki fragmentu), w danym pasmie i typie pojazdu. */
  function fragmentyOdcinka(fragmenty, odc, pasmo) {
    return (fragmenty || []).filter(function (f) {
      if (f.p !== pasmo || String(f.t) !== String(odc.t)) return false;
      for (var i = 0; i + 1 < f.s.length; i++) {
        if (f.s[i] === odc.a && f.s[i + 1] === odc.b) return true;
      }
      return false;
    });
  }

  /* Ranking par wg mediany odchylenia od rozkladu (dane z kalibracja.py).
     kierunek "krotki": rozklad daje za malo czasu - najwieksze dodatnie
     odchylenie na gorze; "dlugi": za duzo - najbardziej ujemne na gorze.
     Para z odchyleniem po drugiej stronie zera nie trafia do listy. */
  function rankingPar(pary, kierunek, typ, tylkoIstotne, ile) {
    var znak = kierunek === "dlugi" ? -1 : 1;
    return pary
      .filter(function (p) {
        return pasujeTyp(p, typ) && (!tylkoIstotne || p.i) && znak * p.d > 0;
      })
      .sort(function (x, y) { return znak * (y.d - x.d) || x.a.localeCompare(y.a); })
      .slice(0, ile || 15);
  }

  /* Skala wykresu schodow: os x do xmax metrow (dalsze przedzialy na krawedzi),
     os y od zera do najwiekszej mediany z zapasem, siatka co 60 s. */
  function skalaSchodow(schody, xmax) {
    var ymax = Math.max.apply(null, [120].concat(schody.map(function (s) {
      return Math.max(s.o, s.s);
    }))) * 1.1;
    return { xmax: xmax || 1600, ymax: Math.ceil(ymax / 60) * 60 };
  }

  function liczba(x, miejsc) { return x.toFixed(miejsc).replace(".", ","); }
  function fmtIloraz(x) {
    return x >= 1 ? "×" + liczba(x, 2) : "÷" + liczba(1 / x, 2);
  }
  // znak wg wartosci po zaokragleniu: +0,3 s to "0 s", nie "+0 s"
  function znak(r) { return r > 0 ? "+" : r < 0 ? "−" : ""; }
  function fmtRoznica(s) {
    var r = Math.round(s);
    return znak(r) + Math.abs(r) + " s";
  }
  function fmtOpozn(s) {
    var a = Math.abs(Math.round(s)), m = Math.floor(a / 60), r = a % 60;
    var z = znak(Math.round(s));
    return z + (m ? m + " min " + String(r).padStart(2, "0") + " s" : r + " s");
  }
  function fmtProc(p) { return Math.round(100 * p) + "%"; }
  function fmtGodz(h) {
    if (h === DOBA) return "cała doba";
    return String(h).padStart(2, "0") + ":00–" + String(h).padStart(2, "0") + ":59";
  }
  function fmtPrzedzial(lo, hi) {
    if (lo === null || hi === null || lo === undefined || hi === undefined) return "";
    var f = function (s) { return fmtRoznica(s).replace(" s", ""); };
    return "[" + f(lo) + "; " + f(hi) + " s]";
  }
  function fmtPasmo(p) {
    var x = ROZKLAD.pasma[p];
    return x ? String(x[0]).padStart(2, "0") + ":00–" + String(x[1]).padStart(2, "0") + ":59" : "";
  }
  function fmtWartosc(v, tryb) {
    return tryb === "iloraz" ? fmtIloraz(v) : tryb === "roznica" || tryb === "rozklad" ? fmtRoznica(v)
         : tryb === "opoznienie" ? fmtOpozn(v) : fmtProc(v);
  }
  var TYPY = { "0": "tramwaj", "3": "autobus" };

  function nazwa(odc, przystanki) {
    var a = przystanki[odc.a] || odc.a, b = przystanki[odc.b] || odc.b;
    // dwa slupki tego samego wezla ("Rondo Rataje -> Rondo Rataje")
    return a === b ? a + " (wewnątrz węzła)" : a + " → " + b;
  }

  var W_GRANICACH = "w granicach, które może dać zapis rozkładu w pełnych minutach";

  /* Opis trybu "rozklad": linia najdalej od zera z pomiarem, rozkladem,
     efektem i przedzialem, pozostale linie, iloraz godzina/doba z mapy korkow
     i fragmenty potwierdzone w H3 przechodzace przez odcinek. */
  function opisRozkladu(odc, godz, przystanki, fragmenty) {
    var p = pasmoGodziny(godz), c = komorka(odc, godz, "rozklad");
    if (p < 0) return "\n" + fmtGodz(godz) + ": poza pasmami dnia (" + fmtPasmo(0).slice(0, 5) +
                      "–" + fmtPasmo(ROZKLAD.pasma.length - 1).slice(-5) + ")";
    var t = "\npasmo " + fmtPasmo(p) + ", dni robocze";
    if (!c) return t + "\nza mało dób z przejazdami";
    var x = c[0];
    t += "\nlinia " + x[0] + ": zmierzona mediana " + Math.round(x[5]) + " s, rozkładowa " +
         Math.round(x[6]) + " s\nefekt " + fmtRoznica(x[2]) + " " + fmtPrzedzial(x[3], x[4]) +
         ", " + x[1] + " dób\n" + kierunekRozkladu(x[2]);
    if (c.length > 1) {
      t += "\ninne linie: " + c.slice(1, 6).map(function (y) {
        return y[0] + " " + fmtRoznica(y[2]);
      }).join(", ") + (c.length > 6 ? " …" : "");
    }
    var h = odc.h && odc.h[String(godz)];
    if (h) t += "\n" + fmtGodz(godz) + " wobec doby odcinka: " + fmtIloraz(h[2]);
    // fragment wybrany na IX (przedzial z IX), potwierdzony na XI: na mapie
    // listopadowej najpierw efekt listopadowy (bez przedzialu - H3 go nie liczy)
    var fr = fragmentyOdcinka(fragmenty, odc, p);
    if (fr.length) t += "\nfragmenty potwierdzone w H3 (" + fr.length + "):";
    fr.slice(0, MAKS_FRAGMENTOW).forEach(function (f) {
      t += "\n· linia " + f.l + ", " + (przystanki[f.s[0]] || f.s[0]) +
           " → " + (przystanki[f.s[f.s.length - 1]] || f.s[f.s.length - 1]) + " (" +
           (f.s.length - 1) + " odc.), efekt skumulowany " + (ROZKLAD.okres === "xi"
             ? fmtRoznica(f.e11) + " (" + f.n11 + " dób), we wrześniu " + fmtRoznica(f.e) + " " +
               fmtPrzedzial(f.lo, f.hi)
             : fmtRoznica(f.e) + " " + fmtPrzedzial(f.lo, f.hi) + ", w listopadzie " + fmtRoznica(f.e11));
    });
    if (fr.length > MAKS_FRAGMENTOW) t += "\n· … i " + (fr.length - MAKS_FRAGMENTOW) + " innych";
    return t;
  }
  var MAKS_FRAGMENTOW = 6;

  /* Kierunek odchylenia; |efekt| < 60 s - zapis w pelnych minutach, bez kierunku. */
  function kierunekRozkladu(e) {
    if (wGranicachZaokraglenia(e)) return W_GRANICACH;
    return e > 0 ? "rozkład daje za mało czasu" : "rozkład daje za dużo czasu";
  }

  /* Wniosek jednym zdaniem dla czytelnika (panel); liczby i przedzialy -
     w szczegolach (opis). */
  function godzinyPasma(p) {
    var x = ROZKLAD.pasma[p];
    return x[0] + "–" + (x[1] + 1);
  }
  function godzinyGodz(h) { return h + "–" + (h + 1); }
  function wGodz(h) { return h === DOBA ? "w ciągu całej doby" : "w godz. " + godzinyGodz(h); }
  /* Rozklad, cala doba: para z rankingu kalibracji (wszystkie linie razem). */
  function wniosekRozkladuDoby(odc) {
    var x = odc.rd;
    if (!x) return "Za mało przejazdów, żeby ocenić rozkład na tym odcinku.";
    if (wGranicachZaokraglenia(x.d)) {
      return "W ciągu całej doby (wszystkie linie razem) odcinek mieści się w rozkładzie: różnica " +
        fmtRoznica(x.d) + " nie przekracza dokładności rozkładu (pełne minuty).";
    }
    return "W ciągu całej doby (wszystkie linie razem) rozkład daje na tym odcinku za " +
      (x.d > 0 ? "mało" : "dużo") + " czasu: przejazd trwa zwykle " + sek(x.o) +
      ", rozkład przewiduje " + sek(x.s) + "." + (x.i ? "" : " Różnica nieistotna statystycznie.");
  }
  function opisRozkladuDoby(odc) {
    var x = odc.rd;
    if (!x) return "\ncała doba: za mało przejazdów";
    return "\ncała doba, wszystkie linie razem, dni robocze\nzmierzona mediana " + Math.round(x.o) +
      " s, rozkładowa " + Math.round(x.s) + " s\nróżnica " + fmtRoznica(x.d) + " ± " + Math.round(x.se) +
      " s, " + (x.i ? "istotna" : "nieistotna") + "\nw rozkładzie zmieściło się " + Math.round(x.pct) +
      "% przejazdów (" + x.n + ")\n" + kierunekRozkladu(x.d);
  }
  function sek(s) { return Math.abs(Math.round(s)) + " s"; }

  function wniosek(odc, godz, przystanki, tryb, fragmenty) {
    if (tryb === "rozklad" && godz === DOBA) return wniosekRozkladuDoby(odc);
    if (tryb === "rozklad") {
      var p = pasmoGodziny(godz), c = komorka(odc, godz, "rozklad");
      if (p < 0) return "O tej godzinie rozkład nie jest oceniany (pasma dnia " +
        ROZKLAD.pasma[0][0] + "–" + (ROZKLAD.pasma[ROZKLAD.pasma.length - 1][1] + 1) + ").";
      if (!c) return "Za mało dni z przejazdami, żeby ocenić rozkład w godz. " + godzinyPasma(p) + ".";
      var x = c[0], g = " w godz. " + godzinyPasma(p), t;
      if (!wGranicachZaokraglenia(x[2])) {
        t = "Rozkład daje linii " + x[0] + g + " za " + (x[2] > 0 ? "mało" : "dużo") +
          " czasu: przejazd trwa zwykle " + sek(x[5]) + ", rozkład przewiduje " + sek(x[6]) + ".";
      } else {
        t = "Linia " + x[0] + g + " mieści się w rozkładzie: różnica " + fmtRoznica(x[2]) +
          " nie przekracza dokładności rozkładu (pełne minuty).";
      }
      var fr = fragmentyOdcinka(fragmenty, odc, p).slice().sort(function (a, b) {
        return Math.abs(b.e) - Math.abs(a.e);
      });
      if (fr.length) {
        var f = fr[0], e = ROZKLAD.okres === "xi" ? f.e11 : f.e;
        t += " Odcinek należy do ciągu " + (przystanki[f.s[0]] || f.s[0]) + " → " +
          (przystanki[f.s[f.s.length - 1]] || f.s[f.s.length - 1]) + ", na którym linia " + f.l +
          (e > 0 ? " traci łącznie " + sek(e) + " wobec rozkładu" : " ma łącznie " + sek(e) + " zapasu") +
          " — powtarzalnie we wrześniu i w listopadzie." +
          (fr.length > 1 ? " Takich ciągów przez ten odcinek: " + fr.length + "." : "");
      }
      return t;
    }
    var k = komorka(odc, godz, tryb || "iloraz");
    if (!k) return "Za mało przejazdów " + wGodz(godz) + ".";
    if (TRYBY[tryb || "iloraz"].zrodlo === "o") {
      var m = k[1], stan = Math.round(m) === 0 ? "przyjeżdżają zwykle o czasie"
        : m > 0 ? "są zwykle spóźnione o " + fmtOpozn(m).slice(1)
        : "przyjeżdżają zwykle " + fmtOpozn(m).slice(1) + " przed czasem";
      return "Pojazdy planowo na " + (przystanki[odc.b] || odc.b) + " " + wGodz(godz) +
        " " + stan + "; punktualnie " + fmtProc(k[2]) + " z " + k[0] + " przyjazdów.";
    }
    var r = k[2], ile = r >= 2 ? liczba(r, 1) + " raza dłużej" : r >= 1.05 ? "o " + Math.round(100 * (r - 1)) + "% dłużej"
      : r <= 0.95 ? "o " + Math.round(100 * (1 - r)) + "% krócej" : "tyle co";
    return "W godz. " + godzinyGodz(godz) + " przejazd trwa zwykle " + Math.round(k[1]) + " s, " + ile +
      " niż typowo w ciągu doby (" + Math.round(odc.d[1]) + " s); " + k[0] + " przejazdów.";
  }

  /* Ranking par: wniosek - ile par ma istotnie za malo / za duzo czasu
     PONAD granice zapisu w pelnych minutach (MATH.md par. 2). Sama
     istotnosc nie wystarcza: przy tysiacach przejazdow test znakow
     potwierdza tez stale przesuniecie z zaokraglenia (do 60 s na parze). */
  function podsumowaniePar(pary, typ) {
    var w = pary.filter(function (p) { return pasujeTyp(p, typ); });
    var ponad = function (p) { return p.i && Math.abs(p.d) >= ROZKLAD.prog; };
    var malo = w.filter(function (p) { return ponad(p) && p.d > 0; }).length;
    var duzo = w.filter(function (p) { return ponad(p) && p.d < 0; }).length;
    var rodzaj = typ === "0" ? " tramwajowych" : typ === "3" ? " autobusowych" : "";
    return "Rozkład daje za mało czasu o ponad " + ROZKLAD.prog + " s na " + malo + " z " + w.length +
      " par przystanków" + rodzaj + ", za dużo — na " + duzo +
      ". Mniejsze odchylenia może dać zapis rozkładu w pełnych minutach.";
  }

  /* Tooltip: nazwa, jedna liczba, kierunek. Pelny opis (opis) - w panelu
     po kliknieciu, takze na telefonie, gdzie tooltip sie nie otwiera. */
  function opisKrotki(odc, godz, przystanki, tryb, fragmenty) {
    var glowa = nazwa(odc, przystanki) + " (" + (TYPY[odc.t] || "typ " + odc.t) + ")";
    if (tryb === "rozklad" && godz === DOBA) {
      return glowa + (odc.rd ? "\ncała doba, wszystkie linie: " + fmtRoznica(odc.rd.d) + ", " +
        (wGranicachZaokraglenia(odc.rd.d) ? "w granicach ±" + ROZKLAD.prog + " s" : kierunekRozkladu(odc.rd.d))
        : "\ncała doba: za mało przejazdów");
    }
    if (tryb === "rozklad") {
      var p = pasmoGodziny(godz), c = komorka(odc, godz, "rozklad");
      if (p < 0) return glowa + "\npoza pasmami dnia";
      if (!c) return glowa + "\nza mało dób z przejazdami";
      var fr = fragmentyOdcinka(fragmenty, odc, p).length;
      return glowa + "\nlinia " + c[0][0] + ": " + fmtRoznica(c[0][2]) + ", " +
        (wGranicachZaokraglenia(c[0][2]) ? "w granicach ±" + ROZKLAD.prog + " s" : kierunekRozkladu(c[0][2])) +
        (c.length > 1 ? "\n+ " + (c.length - 1) + (c.length > 2 ? " inne linie" : " inna linia") : "") +
        (fr ? "\nw " + fr + (fr > 1 ? " fragmentach potwierdzonych" : " fragmencie potwierdzonym") +
              " w H3" : "");
    }
    var k = komorka(odc, godz, tryb || "iloraz");
    if (!k) return glowa + "\n" + fmtGodz(godz) + ": za mało przejazdów";
    if (TRYBY[tryb || "iloraz"].zrodlo === "o") {
      return glowa + "\n" + fmtGodz(godz) + ": " + fmtOpozn(k[1]) + ", punktualnie " + fmtProc(k[2]);
    }
    return glowa + "\n" + fmtGodz(godz) + ": " + Math.round(k[1]) + " s, " + fmtIloraz(k[2]) +
      " wobec doby";
  }

  function opis(odc, godz, przystanki, tryb, fragmenty) {
    var glowa = nazwa(odc, przystanki) + " (" + (TYPY[odc.t] || "typ " + odc.t) + ")";
    if (tryb === "rozklad") return glowa + (godz === DOBA ? opisRozkladuDoby(odc)
                                                          : opisRozkladu(odc, godz, przystanki, fragmenty));
    var c = komorka(odc, godz, tryb || "iloraz");
    if (!c) return glowa + "\n" + fmtGodz(godz) + ": za mało przejazdów";
    if (TRYBY[tryb || "iloraz"].zrodlo === "o") {
      return glowa + "\nprzyjazd na " + (przystanki[odc.b] || odc.b) + ", " +
        (godz === DOBA ? "cała doba" : "planowo " + fmtGodz(godz)) + ":\nmediana opóźnienia " + fmtOpozn(c[1]) +
        ", punktualnie " + fmtProc(c[2]) + "\nprzyjazdów: " + c[0];
    }
    return glowa + "\n" + fmtGodz(godz) + ": " + Math.round(c[1]) + " s (cała doba "
      + Math.round(odc.d[1]) + " s, " + fmtIloraz(c[2]) + ", "
      + fmtRoznica(c[1] - odc.d[1]) + ")\nprzejazdów: " + c[0];
  }

  /* Tabela punktualnosci (23.09: kierunek, kolejnosc na trasie, zjazdy osobno).
     d = {wiersze, trasy} z web/opoznienia.py:
       wiersze: {s: stop_id|"*", p: nazwa|"*", l: linia|"*", k: kierunek, n, przed, punkt, po, med, p90}
       trasy:   {linia: {kierunek: {cel, przystanki: [stop_id...]}}} - wariant glowny
     Zwraca {glowne, inne}: glowne - na glownej trasie (w jej kolejnosci),
     inne - zjazdy, objazdy, kursy skrocone (malejaco wg liczby przyjazdow).
       - linia (+ kierunek): przystanki linii w kolejnosci trasy
       - przystanek: suma "*" + linie w kierunkach; linia na tym przystanku
         poza swoja glowna trasa -> inne
       - nic: linie x kierunki w calej sieci, najgorsze na gorze */
  function naTrasie(d, r) {
    var t = d.trasy[r.l] && d.trasy[r.l][r.k];
    return t ? t.przystanki.indexOf(r.s) : -1;
  }
  function udzial(r) { return r.punkt / r.n; }

  function filtrPunkt(d, przystanek, linia, kierunek) {
    var w = d.wiersze, glowne, inne;
    if (linia && !przystanek) {
      var k = kierunek || Object.keys(d.trasy[linia] || {})[0];
      var wl = w.filter(function (r) { return r.l === linia && r.k === k && r.s !== "*"; });
      glowne = wl.filter(function (r) { return naTrasie(d, r) >= 0; })
                 .sort(function (a, b) { return naTrasie(d, a) - naTrasie(d, b); });
      inne = wl.filter(function (r) { return naTrasie(d, r) < 0; })
               .sort(function (a, b) { return b.n - a.n; });
      var suma = w.filter(function (r) { return r.s === "*" && r.p === "*" && r.l === linia && r.k === k; });
      return { glowne: suma.concat(glowne), inne: inne };
    }
    if (przystanek) {
      var wp = w.filter(function (r) {
        return r.p === przystanek && (!linia || r.l === linia);
      });
      var sumy = linia ? [] : wp.filter(function (r) { return r.s === "*"; });
      var reszta = wp.filter(function (r) { return r.s !== "*"; });
      var porz = function (a, b) {
        return a.l.localeCompare(b.l, "pl", { numeric: true }) || a.k.localeCompare(b.k);
      };
      return { glowne: sumy.concat(reszta.filter(function (r) { return naTrasie(d, r) >= 0; }).sort(porz)),
               inne: reszta.filter(function (r) { return naTrasie(d, r) < 0; }).sort(porz) };
    }
    return { glowne: w.filter(function (r) { return r.s === "*" && r.p === "*"; })
                      .sort(function (a, b) { return udzial(a) - udzial(b); }),
             inne: [] };
  }

  /* Okresy mapy (data/okresy.json z web/publikuj.py). */
  function fmtData(d) { return d.slice(8, 10) + "." + d.slice(5, 7); }
  /* Etykieta przelacznika: miesiac i rok; zakres dob - w podpowiedzi (opisOkresu). */
  function fmtOkres(o) {
    return o.nazwa + " " + o.od.slice(0, 4);
  }
  function opisOkresu(o) {
    return fmtData(o.od) + "–" + fmtData(o.do) + "." + o.od.slice(0, 4) + ", " + o.n_dob +
      " dób roboczych — " + o.opis;
  }
  /* Okres z adresu (?okres=xi), jesli jest na liscie; inaczej domyslny. */
  function wybierzOkres(lista, zadany) {
    return lista.okresy.some(function (o) { return o.id === zadany; }) ? zadany : lista.domyslny;
  }

  /* Etykiety peronow: ta sama nazwa drugi raz na trasie -> "peron 2". */
  function etykietyPeronow(d, linia, k, nazwy) {
    var t = d.trasy[linia] && d.trasy[linia][k], licz = {}, wynik = {};
    if (!t) return wynik;
    t.przystanki.forEach(function (s) {
      var n = nazwy[s] || s;
      licz[n] = (licz[n] || 0) + 1;
      wynik[s] = licz[n] > 1 ? n + " (peron " + licz[n] + ")" : n;
    });
    return wynik;
  }

  return {
    TRYBY: TRYBY, NASYCENIE: NASYCENIE, MOTYWY: MOTYWY, TYPY: TYPY,
    pozycja: pozycja, kolor: kolor, komorka: komorka, wartosc: wartosc,
    ustawRozklad: ustawRozklad, pasmoGodziny: pasmoGodziny,
    wGranicachZaokraglenia: wGranicachZaokraglenia, fragmentyOdcinka: fragmentyOdcinka,
    fmtPrzedzial: fmtPrzedzial, fmtPasmo: fmtPasmo, W_GRANICACH: W_GRANICACH,
    fmtOkres: fmtOkres, opisOkresu: opisOkresu, wybierzOkres: wybierzOkres,
    DOBA: DOBA, dolaczPary: dolaczPary, linieOdcinka: linieOdcinka, liniaProfilu: liniaProfilu,
    pasujeTyp: pasujeTyp, ranking: ranking, rankingPar: rankingPar, skalaSchodow: skalaSchodow,
    nazwa: nazwa, opis: opis, opisKrotki: opisKrotki, wniosek: wniosek, podsumowaniePar: podsumowaniePar,
    filtrPunkt: filtrPunkt, etykietyPeronow: etykietyPeronow, fmtIloraz: fmtIloraz, fmtRoznica: fmtRoznica,
    fmtOpozn: fmtOpozn, fmtProc: fmtProc, fmtGodz: fmtGodz, fmtWartosc: fmtWartosc
  };
}));
