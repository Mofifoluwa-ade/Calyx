'use client';

import { useEffect } from 'react';
import { drawAllPapers } from './paper';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOut = (x: number) => {
  x = clamp(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

function layoutTop(el: HTMLElement) {
  let top = 0;
  let node: HTMLElement | null = el;
  while (node) {
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return top - window.scrollY;
}

function sectionProgress(el: HTMLElement, startRatio = 0.88, endRatio = 0.28) {
  const top = layoutTop(el);
  const vh = window.innerHeight || 900;
  const start = vh * startRatio;
  const end = vh * endRatio;
  return clamp((start - top) / Math.max(1, start - end));
}

function stampCurve(p: number) {
  if (p <= 0) return { scale: 1.14, opacity: 0 };
  if (p >= 1) return { scale: 1, opacity: 1 };
  const opacity = ease(clamp(p * 3));
  const scale = p < 0.62 ? lerp(1.14, 0.94, ease(p / 0.62)) : lerp(0.94, 1, ease((p - 0.62) / 0.38));
  return { scale, opacity };
}

export function LandingMotion() {
  useEffect(() => {
    const found = document.querySelector<HTMLElement>('.lp');
    if (!found) return;
    const root = found;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const $ = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);
    const $$ = <T extends Element = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];

    const heroTrack = $('.hero-track');
    const heroFront = $('#hero-front');
    const heroBack = $('#hero-back');
    const scrollCue = $('#scroll-cue');
    const lifecycleSec = $('#how-it-works');
    const handoffBridge = $('#handoff-bridge');
    const stubSig3 = $('#stub-sig-3') as SVGPathElement | null;
    const sigLength = stubSig3?.getTotalLength() ?? 0;
    const sidesGrid = $('#sides-grid');
    const sideLeft = $('#side-left');
    const sideRight = $('#side-right');
    const codeCard = $('#code-card');
    const trustCard = $('#trust-card');
    const closingInner = $('#closing-inner');
    const faTicket = $('.fa-ticket');
    const faDir = $('.fa-directory');
    const faNets = $('.fa-networks');
    const faMark = $('.fa-wordmark');

    const fourColumns = window.matchMedia('(min-width:1200px)');
    const twoColumns = window.matchMedia('(min-width:640px)');
    const sideColumns = window.matchMedia('(min-width:1024px)');

    function setText(el: Element | null, text: string) {
      if (el && el.textContent !== text) el.textContent = text;
    }

    function rise(el: HTMLElement | null, p: number, distance = 6) {
      if (!el) return;
      const e = ease(p);
      el.style.opacity = e.toFixed(3);
      el.style.transform = `translateY(${lerp(distance, 0, e).toFixed(1)}px)`;
    }

    function drawPath(el: SVGPathElement | null, p: number, length: number) {
      if (!el) return;
      el.style.strokeDasharray = String(length);
      el.style.strokeDashoffset = (length * (1 - p)).toFixed(2);
      el.style.opacity = p <= 0 ? '0' : '1';
    }

    function drawUnit(el: SVGPathElement | null, value: number) {
      if (!el) return;
      el.style.strokeDasharray = '1';
      el.style.strokeDashoffset = (1 - value).toFixed(3);
      el.style.opacity = value <= 0 ? '0' : '1';
    }

    function setHeroTicket(value: number, state: string, stampOpacity = 1) {
      if (!heroFront) return;
      const rounded = Math.round(value);
      setText(heroFront.querySelector('.released'), `$${rounded}`);
      setText(heroFront.querySelector('.held-value'), `$${150 - rounded}`);
      setText(heroFront.querySelector('.percent'), `${Math.round((value / 150) * 100)}%`);
      const fill = heroFront.querySelector<HTMLElement>('.progress-fill');
      if (fill) fill.style.transform = `scaleX(${value / 150})`;
      heroFront.querySelectorAll<HTMLElement>('.stamps .status-pill').forEach((pill) => {
        const on = pill.dataset.state === state;
        pill.style.opacity = on ? String(stampOpacity) : '0';
        pill.style.transform = `translateY(${on ? (1 - stampOpacity) * 6 : 0}px)`;
      });
      $$('#scroll-steps .scroll-step').forEach((step) => {
        step.classList.toggle('active', (step as HTMLElement).dataset.step === state);
      });
    }

    function renderLifecycle(values: number[]) {
      const [a, b, c, d] = values;
      rise($('#stub-stamp-2'), seg(b, 0.35, 0.75));
      const amount = easeInOut(seg(a, 0, 0.62));
      setText($('#stub-lock-amount'), `$${Math.round(150 * amount)}`);
      const closed = easeInOut(seg(a, 0.3, 0.76));
      const shackle = $('#stub-shackle');
      if (shackle) {
        shackle.style.transform = `translateY(${lerp(-4, 0, closed).toFixed(2)}px) rotate(${lerp(-22, 0, closed).toFixed(2)}deg)`;
      }
      rise($('#stub-stamp-1'), seg(a, 0.6, 1));
      const work = easeInOut(seg(b, 0, 1));
      const bar = $('#stub-bar-2');
      if (bar) bar.style.transform = `scaleX(${work.toFixed(3)})`;
      setText($('#stub-progress-label'), `${Math.round(45 * work)}%`);
      $$('#lifecycle-steps .milestones i').forEach((mark, i) => {
        const f = seg(work, (i + 1) / 3 - 0.04, (i + 1) / 3);
        mark.classList.toggle('done', f >= 1);
      });
      drawPath(stubSig3, c, sigLength);
      const released = $('#stub-split-released');
      const refunded = $('#stub-split-refunded');
      if (released) released.style.transform = `scaleX(${easeInOut(seg(d, 0, 0.42)).toFixed(3)})`;
      if (refunded) refunded.style.transform = `scaleX(${easeInOut(seg(d, 0.3, 0.64)).toFixed(3)})`;
      rise($('#stub-stamp-4a'), seg(d, 0.66, 0.88));
      rise($('#stub-stamp-4b'), seg(d, 0.8, 1));
    }

    function lifecycleProgress() {
      const stubs = $$('#lifecycle-steps .step');
      if (fourColumns.matches && stubs[0]) {
        const t = sectionProgress(stubs[0], 0.77, 0.26);
        return [seg(t, 0, 0.28), seg(t, 0.18, 0.5), seg(t, 0.4, 0.72), seg(t, 0.62, 1)];
      }
      return stubs.map((stub, i) => {
        const delay = twoColumns.matches && i % 2 === 1 ? 0.08 : 0;
        return sectionProgress(stub, 0.72 - delay, 0.24 - delay);
      });
    }

    function renderPrivate(values: number[][]) {
      const cards = [sideLeft, sideRight];
      cards.forEach((card, c) => {
        if (!card) return;
        [...card.querySelectorAll<HTMLElement>('.side-list li')].forEach((li, i) => {
          const e = ease(seg(values[c][i], 0, 0.25));
          li.style.opacity = e.toFixed(3);
          li.style.transform = 'none';
          [...li.children].forEach((child) => {
            (child as HTMLElement).style.transform = e >= 1 ? 'none' : `translateY(${lerp(6, 0, e).toFixed(1)}px)`;
          });
        });
      });

      const [[r1, r2, r3], [a1, a2, a3]] = values;
      const budget = easeInOut(seg(r1, 0.1, 0.78));
      setText($('#pv-budget'), `$${(150 * budget).toFixed(2)}`);
      const lock = easeInOut(seg(r1, 0.65, 1));
      const pvShackle = $('#pv-shackle');
      if (pvShackle) pvShackle.style.transform = `translateY(${lerp(-3, 0, lock).toFixed(2)}px)`;
      drawUnit($('#pv-check') as SVGPathElement | null, easeInOut(seg(r2, 0.3, 0.95)));
      drawUnit($('#pv-return') as SVGPathElement | null, easeInOut(seg(r3, 0.3, 0.95)));

      const pvAddress = $('#pv-address');
      setText(pvAddress, a1 < 0.55 ? '0x4f2a…main' : '0x91c7…a3e8');
      if (pvAddress) {
        const addressShift = a1 < 0.55 ? -2 * seg(a1, 0.4, 0.55) : 2 * (1 - seg(a1, 0.55, 0.72));
        pvAddress.style.transform = `translateY(${addressShift.toFixed(2)}px)`;
        pvAddress.style.display = 'inline-block';
      }
      const link1 = $('#pv-link-1');
      const link2 = $('#pv-link-2');
      if (link1) link1.style.transform = `scaleX(${easeInOut(seg(a2, 0.2, 0.58)).toFixed(3)})`;
      if (link2) link2.style.transform = `scaleX(${easeInOut(seg(a2, 0.58, 0.95)).toFixed(3)})`;

      const parts = ['203', '0', '113', '8'];
      const masked = Math.min(4, Math.floor(seg(a3, 0.32, 0.92) * 4 + 0.0001));
      setText(
        $('#pv-ip'),
        masked === 0 ? parts.join('.') : masked === 4 ? '•••.•••.•••' : parts.map((x, i) => (i < masked ? '•••' : x)).join('.'),
      );
    }

    function privateProgress() {
      return [sideLeft, sideRight].map((card, c) => {
        if (!card) return [1, 1, 1];
        const items = [...card.querySelectorAll<HTMLElement>('.side-list li')];
        if (!sideColumns.matches) {
          return items.map((li, i) => sectionProgress(li, 0.92 - i * 0.015, 0.52 - i * 0.015));
        }
        const delay = c === 1 ? 0.04 : 0;
        const t = sectionProgress(card, 0.86 - delay, 0.2 - delay);
        return [seg(t, 0, 0.36), seg(t, 0.29, 0.66), seg(t, 0.59, 1)];
      });
    }

    function renderBento(final = false) {
      $$('#bt-grid .bt-card').forEach((card) => {
        const p = final ? 1 : sectionProgress(card, 0.92, 0.3);
        const enter = ease(seg(p, 0, 0.3));
        card.style.opacity = lerp(0.25, 1, enter).toFixed(3);
        card.style.transform = p >= 1 ? 'none' : `translateY(${lerp(18, 0, enter).toFixed(1)}px)`;
        [...card.querySelectorAll<HTMLElement>('.bt-checks li')].forEach((li, i) => {
          const c = ease(seg(p, 0.2 + i * 0.18, 0.4 + i * 0.18));
          const icon = li.querySelector<HTMLElement>('.bt-check');
          const path = icon?.querySelector('path');
          if (path) {
            path.style.strokeDasharray = '1';
            path.style.strokeDashoffset = (1 - c).toFixed(3);
          }
          if (icon) {
            icon.style.opacity = lerp(0.25, 1, c).toFixed(3);
            icon.style.transform = `scale(${lerp(0.7, 1, c).toFixed(3)})`;
          }
          const label = li.lastElementChild as HTMLElement | null;
          if (label) label.style.opacity = lerp(0.45, 1, c).toFixed(3);
        });
      });

      const ringCard = $('.bt-ring-card');
      const ringP = final ? 1 : easeInOut(seg(ringCard ? sectionProgress(ringCard, 0.92, 0.3) : 1, 0.1, 0.9));
      const released = 45 * ringP;
      const fill = $('#bt-ring-fill');
      fill?.setAttribute('stroke-dasharray', `${(30 * ringP).toFixed(3)} 100`);
      const money = (n: number) => `$${n.toFixed(2)}`;
      setText($('#bt-ring-amount'), money(released));
      setText($('#bt-ledger-released'), money(released));
      setText($('#bt-ledger-held'), money(150 - released));
      const ringFoot = ringCard?.querySelector<HTMLElement>('.bt-foot');
      if (ringCard && ringFoot) ringCard.style.setProperty('--bt-notch', `${ringFoot.offsetTop}px`);

      const heldCard = $('.bt-held-card');
      const heldP = final ? 1 : easeInOut(seg(heldCard ? sectionProgress(heldCard, 0.92, 0.3) : 1, 0.1, 0.9));
      const heldFill = $('#bt-held-fill');
      if (heldFill) heldFill.style.transform = `scaleX(${heldP.toFixed(4)})`;
      setText($('#bt-held-amount'), money(250 * heldP));
    }

    function footerProgress(el: HTMLElement, startRatio: number, endRatio: number) {
      const vh = window.innerHeight || 900;
      const top = layoutTop(el);
      const start = vh * startRatio;
      let end = vh * endRatio;
      const maxY = Math.max(0, document.documentElement.scrollHeight - vh);
      const bottomTop = top + window.scrollY - maxY;
      if (bottomTop > end) end = bottomTop - Math.max(24, vh * 0.04);
      return clamp((start - top) / Math.max(1, start - end));
    }

    function renderFooterA(final: boolean) {
      const still = final || reduce.matches || root.classList.contains('static-mode');
      if (faTicket) {
        const tp = still ? 1 : ease(footerProgress(faTicket, 0.98, 0.55));
        faTicket.style.opacity = lerp(0.2, 1, tp).toFixed(3);
        faTicket.style.transform = tp >= 1 ? 'none' : `translateY(${lerp(28, 0, tp).toFixed(1)}px)`;
      }
      [faDir, faNets].forEach((el, i) => {
        if (!el) return;
        const p = still ? 1 : ease(footerProgress(el, 0.98 - i * 0.02, 0.62));
        el.style.opacity = lerp(0.15, 1, p).toFixed(3);
        el.style.transform = p >= 1 ? 'none' : `translateY(${lerp(16, 0, p).toFixed(1)}px)`;
      });
      if (faMark) {
        const mp = still ? 1 : ease(footerProgress(faMark, 1.0, 0.78));
        faMark.style.transform = `translateX(-50%) translateY(${lerp(38, 0, mp).toFixed(2)}%)`;
      }
    }

    function renderStats(progress: number, final = false) {
      $$('#stats-row .stat-value').forEach((el) => {
        const raw = el.dataset.target;
        if (!raw) return;
        const target = Number(raw);
        if (!Number.isFinite(target)) return;
        const value = final ? target : target * progress;
        const formatted = Number.isInteger(target)
          ? Math.round(value).toLocaleString('en-US')
          : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        el.textContent = formatted;
      });
    }

    function renderScroll() {
      const y = window.scrollY;
      const vh = window.innerHeight || 900;
      const desktop = !window.matchMedia('(max-width:1023px)').matches;
      const still = reduce.matches || root.classList.contains('static-mode');

      let hp = 0;
      if (heroTrack) {
        hp = desktop
          ? clamp(y / Math.max(1, heroTrack.offsetHeight - vh))
          : clamp(y / Math.min(720, Math.max(420, heroTrack.offsetHeight * 0.62)));
      }

      let value = 0;
      let state = 'locked';
      let so = 1;
      let recoil = 0;
      if (hp < 0.14) {
        value = 0;
        state = 'locked';
      } else if (hp < 0.46) {
        value = 45 * easeInOut(seg(hp, 0.14, 0.44));
        state = 'progress';
        so = stampCurve(seg(hp, 0.14, 0.26)).opacity;
        const hit = seg(hp, 0.19, 0.29);
        if (hit > 0 && hit < 1) recoil = Math.sin(hit * Math.PI) * 3;
      } else if (hp < 0.72) {
        value = lerp(45, 150, easeInOut(seg(hp, 0.46, 0.7)));
        state = 'progress';
      } else {
        value = 150;
        state = 'settled';
        so = stampCurve(seg(hp, 0.72, 0.84)).opacity;
        const hit = seg(hp, 0.77, 0.87);
        if (hit > 0 && hit < 1) recoil = Math.sin(hit * Math.PI) * 3.5;
      }
      setHeroTicket(value, state, so);

      const handoff = desktop ? easeInOut(seg(hp, 0.85, 1)) : 0;
      if (heroFront) {
        heroFront.style.transform = `translateY(${(recoil * 0.5 + handoff * 12).toFixed(1)}px) rotate(${lerp(-3, -1, handoff).toFixed(2)}deg)`;
      }
      if (heroBack) {
        heroBack.style.transform = `translateY(${(handoff * 4).toFixed(1)}px) rotate(${lerp(5, 3, handoff).toFixed(2)}deg)`;
        heroBack.style.opacity = '1';
      }
      if (scrollCue) scrollCue.style.opacity = clamp(1 - hp * 10).toFixed(2);

      const stubs = $$('#lifecycle-steps .step');
      if (lifecycleSec && handoffBridge) {
        const lp = sectionProgress(lifecycleSec, 0.9, 0.18);
        handoffBridge.style.transform = `scaleY(${ease(seg(lp, 0, 0.25)).toFixed(3)})`;
        stubs.forEach((stub, i) => {
          const sp = desktop ? ease(seg(lp, i * 0.14, i * 0.14 + 0.34)) : ease(sectionProgress(stub, 1.0, 0.48));
          stub.style.opacity = sp.toFixed(3);
          stub.style.transform = `translateY(${lerp(24, 0, sp).toFixed(1)}px)`;
        });
      }

      renderLifecycle(still ? [1, 1, 1, 1] : lifecycleProgress());
      renderBento(still);

      const statsRow = $('#stats-row');
      if (statsRow) renderStats(ease(sectionProgress(statsRow, 0.92, 0.46)), still);

      $$('#job-rows .job-row').forEach((row) => {
        const rp = ease(sectionProgress(row, 1.0, 0.62));
        row.style.opacity = rp.toFixed(3);
        row.style.transform = `translateY(${lerp(desktop ? 32 : 20, 0, rp).toFixed(1)}px)`;
        const released = row.querySelector<HTMLElement>('.ss-released');
        if (released) released.style.opacity = lerp(0.35, 1, easeInOut(sectionProgress(row, 0.96, 0.48))).toFixed(3);
      });

      if (sidesGrid && sideLeft && sideRight) {
        const sidesE = ease(sectionProgress(sidesGrid, 1.0, 0.38));
        if (desktop) {
          const parallax = easeInOut(sectionProgress(sidesGrid, 0.38, -0.45));
          sideLeft.style.opacity = sidesE.toFixed(3);
          sideRight.style.opacity = sidesE.toFixed(3);
          sideLeft.style.transform = `translateY(${(lerp(24, 0, sidesE) + 20 * parallax).toFixed(1)}px)`;
          sideRight.style.transform = `translateY(${lerp(48, 0, sidesE).toFixed(1)}px)`;
        } else {
          [sideLeft, sideRight].forEach((card, i) => {
            const p = ease(sectionProgress(card, 1.0, 0.48));
            card.style.opacity = p.toFixed(3);
            card.style.transform = `translateY(${lerp(i ? 24 : 16, 0, p).toFixed(1)}px)`;
          });
        }
      }

      if (codeCard) {
        const cp = sectionProgress(codeCard, 0.9, 0.28);
        $$('#code-lines .code-line').forEach((line, i, lines) => {
          const start = (i / lines.length) * 0.68;
          const lpLine = ease(seg(cp, start, start + 0.22));
          line.style.opacity = lpLine.toFixed(3);
          line.style.transform = `translateY(${lerp(6, 0, lpLine).toFixed(1)}px)`;
        });
      }

      if (trustCard) {
        const tp = ease(sectionProgress(trustCard, 0.92, 0.52));
        trustCard.style.opacity = lerp(0.35, 1, tp).toFixed(3);
        trustCard.style.transform = `translateY(${lerp(12, 0, tp).toFixed(1)}px)`;
      }

      renderPrivate(still ? [[1, 1, 1], [1, 1, 1]] : privateProgress());

      $$('.band .section-head, .builders-copy, .stats, .board-head').forEach((el) => {
        const p = ease(sectionProgress(el, 0.98, 0.6));
        el.style.opacity = p.toFixed(3);
        el.style.transform = `translateY(${lerp(24, 0, p).toFixed(1)}px)`;
      });

      if (closingInner) {
        const clp = ease(sectionProgress(closingInner, 0.95, 0.58));
        closingInner.style.opacity = lerp(0.25, 1, clp).toFixed(3);
        closingInner.style.transform = `translateY(${lerp(18, 0, clp).toFixed(1)}px)`;
      }
      renderFooterA(false);
    }

    function applyFinalState() {
      renderBento(true);
      $$('.band .section-head, .builders-copy, .stats, .board-head').forEach((el) => {
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
      setHeroTicket(150, 'settled', 1);
      if (heroFront) heroFront.style.transform = 'rotate(-3deg)';
      if (heroBack) {
        heroBack.style.transform = 'rotate(5deg)';
        heroBack.style.opacity = '1';
      }
      if (scrollCue) scrollCue.style.opacity = '0';
      if (handoffBridge) handoffBridge.style.transform = 'scaleY(1)';
      $$('#lifecycle-steps .step').forEach((stub) => {
        stub.style.opacity = '1';
        stub.style.transform = 'none';
      });
      renderLifecycle([1, 1, 1, 1]);
      renderStats(1, true);
      $$('#job-rows .job-row').forEach((row) => {
        row.style.opacity = '1';
        row.style.transform = 'none';
        const released = row.querySelector<HTMLElement>('.ss-released');
        if (released) released.style.opacity = '1';
      });
      renderPrivate([[1, 1, 1], [1, 1, 1]]);
      if (sideLeft) {
        sideLeft.style.opacity = '1';
        sideLeft.style.transform = 'none';
      }
      if (sideRight) {
        sideRight.style.opacity = '1';
        sideRight.style.transform = 'none';
      }
      $$('#code-lines .code-line').forEach((line) => {
        line.style.opacity = '1';
        line.style.transform = 'none';
      });
      if (trustCard) {
        trustCard.style.opacity = '1';
        trustCard.style.transform = 'none';
      }
      if (closingInner) {
        closingInner.style.opacity = '1';
        closingInner.style.transform = 'none';
      }
      renderFooterA(true);
    }

    let ticking = false;
    const onScroll = () => {
      if (reduce.matches) return;
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          renderScroll();
        });
      }
    };
    const onResize = () => {
      drawAllPapers(root);
      if (reduce.matches) applyFinalState();
      else renderScroll();
    };

    const menu = $('.menu-toggle');
    const links = $('#nav-links');
    const onMenu = () => {
      if (!menu || !links) return;
      const open = links.classList.toggle('open');
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    };
    const onNavClick = (event: Event) => {
      if ((event.target as HTMLElement).closest('a') && links && menu) {
        links.classList.remove('open');
        menu.setAttribute('aria-expanded', 'false');
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    menu?.addEventListener('click', onMenu);
    links?.addEventListener('click', onNavClick);

    const onFeed = () => {
      drawAllPapers(root);
      if (reduce.matches) applyFinalState();
      else renderScroll();
    };
    window.addEventListener('calyx:landing-feed', onFeed);

    drawAllPapers(root);
    void document.fonts.ready.then(() => {
      drawAllPapers(root);
      if (reduce.matches) applyFinalState();
      else renderScroll();
    });

    if (!reduce.matches && window.scrollY < 40) {
      root.classList.add('do-intro');
      renderScroll();
    } else {
      applyFinalState();
    }

    const onReduce = () => {
      if (reduce.matches) applyFinalState();
      else renderScroll();
    };
    reduce.addEventListener('change', onReduce);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      menu?.removeEventListener('click', onMenu);
      links?.removeEventListener('click', onNavClick);
      window.removeEventListener('calyx:landing-feed', onFeed);
      reduce.removeEventListener('change', onReduce);
    };
  }, []);

  return null;
}
