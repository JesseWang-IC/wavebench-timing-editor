import {
  getBitfieldFill,
  type BitfieldDocument,
} from './bitfield.ts';
import { buildBitfieldRenderPlan } from './bitfield-layout.ts';
import type { ThemeMode } from './types.ts';

export type BitfieldExportOptions = {
  theme: ThemeMode;
  includeTitle: boolean;
  width?: number;
};

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

export function buildBitfieldExportSvg(doc: BitfieldDocument, options: BitfieldExportOptions): string {
  const totalWidth = Math.max(760, options.width ?? 960);
  const titleH = options.includeTitle && doc.title.trim() ? 38 : 12;
  const plan = buildBitfieldRenderPlan(doc, { width: totalWidth, topOffset: titleH });
  const totalHeight = plan.totalHeight;
  const isDark = options.theme === 'dark';

  const pal = isDark
    ? {
        bg: '#141820',
        stroke: '#dfe5ee',
        tick: '#8592a6',
        varTick: '#2dd4bf',
        text: '#f3f6fa',
        muted: '#9aa6b8',
        attr: '#7eb6ff',
        leader: '#64748b',
        rsvdFill: '#1b212c',
        rsvdHatch: 'rgba(255,255,255,0.35)',
        tblHeaderBg: '#1a202b',
        tblBorder: '#354157',
        tblDivider: '#232b3a',
        tblHeaderText: '#aab5c6',
        tblBits: '#cbd5e1',
        tblDesc: '#9aa6b8',
        tblSwatchBorder: '#64748b',
      }
    : {
        bg: '#ffffff',
        stroke: '#000000',
        tick: '#556070',
        varTick: '#0f766e',
        text: '#111111',
        muted: '#4b5563',
        attr: '#0041c4',
        leader: '#64748b',
        rsvdFill: '#f5f6f8',
        rsvdHatch: 'rgba(0,0,0,0.35)',
        tblHeaderBg: '#f8fafc',
        tblBorder: '#cbd5e1',
        tblDivider: '#eef2f6',
        tblHeaderText: '#475569',
        tblBits: '#334155',
        tblDesc: '#475569',
        tblSwatchBorder: '#475569',
      };

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${fmt(totalHeight)}" viewBox="0 0 ${totalWidth} ${fmt(totalHeight)}">`,
  );
  parts.push(`<defs>`);
  parts.push(
    `<pattern id="bf-rsvd-hatch" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">`
      + `<rect width="6" height="6" fill="${pal.rsvdFill}" />`
      + `<line x1="0" y1="0" x2="0" y2="6" stroke="${pal.rsvdHatch}" stroke-width="0.7" />`
      + `</pattern>`,
  );
  parts.push(`</defs>`);
  parts.push(`<style>`);
  parts.push(
    `.bf-title{font:500 14px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}`
      + `.bf-bit{font:400 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.tick}}`
      + `.bf-short{font:500 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.tick}}`
      + `.bf-short-var{font:600 11px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.varTick}}`
      + `.bf-name{font:400 13px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}`
      + `.bf-name-vert{font:500 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text};letter-spacing:0.02em}`
      + `.bf-attr{font:500 10.5px "Helvetica Neue",Helvetica,Arial,sans-serif;fill:${pal.attr}}`
      + `.bf-note{font:400 11px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.muted}}`
      + `.bf-tbl-hdr{font:600 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.tblHeaderText}}`
      + `.bf-tbl-bits{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;font-variant-numeric:tabular-nums;fill:${pal.tblBits}}`
      + `.bf-tbl-name{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.text}}`
      + `.bf-tbl-attr{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.attr}}`
      + `.bf-tbl-attr-rsvd{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.muted}}`
      + `.bf-tbl-reset{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;font-variant-numeric:tabular-nums;fill:${pal.tblBits}}`
      + `.bf-tbl-desc{font:400 11.5px "Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei UI",sans-serif;fill:${pal.tblDesc}}`,
  );
  parts.push(`</style>`);

  parts.push(`<rect width="${totalWidth}" height="${fmt(totalHeight)}" fill="${pal.bg}" />`);

  if (options.includeTitle && doc.title.trim()) {
    parts.push(`<text x="${plan.padX}" y="24" class="bf-title">${escapeXml(doc.title)}</text>`);
    const rightMeta = plan.scaleMode === 'free' ? 'WaveBench' : `${doc.totalBits}-bit · WaveBench`;
    parts.push(`<text x="${totalWidth - plan.padX}" y="24" text-anchor="end" class="bf-bit">${rightMeta}</text>`);
  }

  for (const lane of plan.lanes) {
    for (const c of lane.cells) {
      const { cell, x, w, cx, boxY, boxH, rawName, labelMode, labelFontSize, topLabel, topLabelFontSize, topBitLabels, variable, showBitTicks, textColor, textBold, textItalic } = c;
      const fill = cell.field.reserved
        ? 'url(#bf-rsvd-hatch)'
        : getBitfieldFill(cell.field.color, options.theme);

      // Minimal top label (bits / short length / none — zero brackets, collision-free!)
      if (plan.topLabelMode === 'bits') {
        for (const lbl of topBitLabels) {
          const szAttr = lbl.fontSize !== 11 ? ` style="font-size:${fmt(lbl.fontSize)}px"` : '';
          parts.push(
            `<text x="${fmt(lbl.x)}" y="${fmt(boxY - 6)}" text-anchor="${lbl.textAnchor}" class="bf-bit"${szAttr}>${escapeXml(lbl.text)}</text>`,
          );
        }
      } else if (plan.topLabelMode === 'length' && topLabel) {
        const labelY = variable ? boxY - 12 : boxY - 7;
        const szAttr = topLabelFontSize !== 11 ? ` style="font-size:${fmt(topLabelFontSize)}px"` : '';
        parts.push(
          `<text x="${fmt(cx)}" y="${fmt(labelY)}" text-anchor="middle" class="${variable ? 'bf-short-var' : 'bf-short'}"${szAttr}>${escapeXml(topLabel)}</text>`,
        );
      }

      // Field box (with optional double S-wave break for variable-length segments)
      if (variable) {
        const gapHalf = Math.min(6, w * 0.12);
        const gx1 = cx - gapHalf;
        const gx2 = cx + gapHalf;
        const by2 = boxY + boxH;
        parts.push(`<rect x="${fmt(x)}" y="${fmt(boxY)}" width="${fmt(w)}" height="${fmt(boxH)}" fill="${fill}" stroke="none" />`);
        parts.push(
          `<path d="M ${fmt(x)} ${fmt(boxY)} H ${fmt(gx1)} M ${fmt(gx2)} ${fmt(boxY)} H ${fmt(x + w)} V ${fmt(by2)} H ${fmt(gx2)} M ${fmt(gx1)} ${fmt(by2)} H ${fmt(x)} Z" fill="none" stroke="${pal.stroke}" stroke-width="1.15" />`,
        );
        // Top & bottom double S-wave break marks
        for (const edgeY of [boxY, by2]) {
          for (const bx of [gx1 + 1, gx2 + 1]) {
            parts.push(
              `<path d="M ${fmt(bx + 1)} ${fmt(edgeY - 5)} C ${fmt(bx - 3)} ${fmt(edgeY - 2)}, ${fmt(bx + 1)} ${fmt(edgeY + 2)}, ${fmt(bx - 3)} ${fmt(edgeY + 5)}" fill="none" stroke="${pal.stroke}" stroke-width="1.15" stroke-linecap="round" />`,
            );
          }
        }
      } else {
        parts.push(
          `<rect x="${fmt(x)}" y="${fmt(boxY)}" width="${fmt(w)}" height="${fmt(boxH)}" fill="${fill}" stroke="${pal.stroke}" stroke-width="1.15" />`,
        );
      }

      // Subtle inner per-bit ticks along top & bottom edges (only when proportional & unresized)
      if (showBitTicks) {
        for (let b = 1; b < cell.field.bits; b += 1) {
          const tx = x + b * plan.bitW;
          parts.push(
            `<line x1="${fmt(tx)}" y1="${fmt(boxY)}" x2="${fmt(tx)}" y2="${fmt(boxY + 4)}" stroke="${pal.stroke}" stroke-width="0.7" stroke-opacity="0.45" />`,
          );
          parts.push(
            `<line x1="${fmt(tx)}" y1="${fmt(boxY + boxH - 4)}" x2="${fmt(tx)}" y2="${fmt(boxY + boxH)}" stroke="${pal.stroke}" stroke-width="0.7" stroke-opacity="0.45" />`,
          );
        }
      }

      const colorFillAttr = textColor ? ` fill="${textColor}"` : '';
      const buildStyle = (defaultSize: number) => {
        const decls: string[] = [];
        if (labelFontSize !== defaultSize) decls.push(`font-size:${fmt(labelFontSize)}px`);
        if (textColor) decls.push(`fill:${textColor}`);
        if (textBold) decls.push('font-weight:700');
        if (textItalic) decls.push('font-style:italic');
        return decls.length ? ` style="${decls.join(';')}"` : '';
      };

      // Field label
      if (labelMode === 'binary') {
        const attrs = `${colorFillAttr}${buildStyle(13)}`;
        for (let b = 0; b < rawName.length; b += 1) {
          parts.push(
            `<text x="${fmt(x + (b + 0.5) * plan.bitW)}" y="${fmt(boxY + boxH / 2)}" text-anchor="middle" dominant-baseline="central" class="bf-name"${attrs}>${escapeXml(rawName[b])}</text>`,
          );
        }
      } else if (labelMode === 'horizontal' && rawName) {
        const clipId = `bf-clip-${cell.index}`;
        const attrs = `${colorFillAttr}${buildStyle(13)}`;
        parts.push(
          `<clipPath id="${clipId}"><rect x="${fmt(x + 2)}" y="${fmt(boxY + 2)}" width="${fmt(Math.max(0, w - 4))}" height="${fmt(boxH - 4)}" /></clipPath>`,
        );
        parts.push(
          `<text x="${fmt(cx)}" y="${fmt(boxY + boxH / 2)}" text-anchor="middle" dominant-baseline="central" class="bf-name"${attrs} clip-path="url(#${clipId})">${escapeXml(rawName)}</text>`,
        );
      } else if (labelMode === 'vertical' && rawName) {
        const clipId = `bf-clip-${cell.index}`;
        const cy = boxY + boxH / 2;
        const attrs = `${colorFillAttr}${buildStyle(11.5)}`;
        parts.push(
          `<clipPath id="${clipId}"><rect x="${fmt(x + 1.5)}" y="${fmt(boxY + 2)}" width="${fmt(Math.max(0, w - 3))}" height="${fmt(boxH - 4)}" /></clipPath>`,
        );
        parts.push(
          `<g clip-path="url(#${clipId})"><text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ${fmt(cx)} ${fmt(cy)})" class="bf-name-vert"${attrs}>${escapeXml(rawName)}</text></g>`,
        );
      }
    }

    // Callout leaders & texts (callout mode)
    for (const co of lane.callouts) {
      if (co.hasLeader) {
        if (co.hasDot) {
          parts.push(`<circle cx="${fmt(co.anchorX)}" cy="${fmt(co.boxBottom)}" r="2.2" fill="${pal.leader}" />`);
        }
        if (co.kind === 'centered') {
          parts.push(
            `<line x1="${fmt(co.anchorX)}" y1="${fmt(co.boxBottom)}" x2="${fmt(co.anchorX)}" y2="${fmt(co.topY - 4)}" stroke="${pal.leader}" stroke-width="1" />`,
          );
        } else {
          parts.push(
            `<polyline points="${fmt(co.anchorX)},${fmt(co.boxBottom)} ${fmt(co.anchorX)},${fmt(co.elbowY)} ${fmt(co.elbowEndX)},${fmt(co.elbowY)}" fill="none" stroke="${pal.leader}" stroke-width="1" stroke-linejoin="round" />`,
          );
        }
      }

      let lineY = co.topY + 11;
      if (co.attrText) {
        const aDecls: string[] = [];
        if (co.attrColor) aDecls.push(`fill:${co.attrColor}`);
        if (co.attrBold) aDecls.push('font-weight:700');
        if (co.attrItalic) aDecls.push('font-style:italic');
        const aFill = co.attrColor ? ` fill="${co.attrColor}"` : '';
        const aStyle = aDecls.length ? ` style="${aDecls.join(';')}"` : '';
        parts.push(
          `<text x="${fmt(co.textX)}" y="${fmt(lineY)}" text-anchor="${co.textAnchor}" class="bf-attr"${aFill}${aStyle}>${escapeXml(co.attrText)}</text>`,
        );
        lineY += 15;
      }
      for (const line of co.noteLines) {
        parts.push(
          `<text x="${fmt(co.textX)}" y="${fmt(lineY)}" text-anchor="${co.textAnchor}" class="bf-note">${escapeXml(line)}</text>`,
        );
        lineY += 15;
      }
    }
  }

  // Optional Datasheet Register / Frame Field Table (table mode)
  if (plan.table) {
    const t = plan.table;
    const cols = t.columns;
    const xEnd = t.x + t.width;

    parts.push(`<rect x="${fmt(t.x)}" y="${fmt(t.y)}" width="${fmt(t.width)}" height="${fmt(t.headerHeight)}" fill="${pal.tblHeaderBg}" />`);
    parts.push(`<line x1="${fmt(t.x)}" y1="${fmt(t.y)}" x2="${fmt(xEnd)}" y2="${fmt(t.y)}" stroke="${pal.tblBorder}" stroke-width="1" />`);
    parts.push(`<line x1="${fmt(t.x)}" y1="${fmt(t.y + t.headerHeight)}" x2="${fmt(xEnd)}" y2="${fmt(t.y + t.headerHeight)}" stroke="${pal.tblBorder}" stroke-width="1" />`);

    const hdrCy = t.y + t.headerHeight / 2;
    parts.push(`<text x="${fmt(cols.bitsX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">${t.firstColHeader}</text>`);
    parts.push(`<text x="${fmt(cols.fieldSwatchX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Field</text>`);
    if (cols.showAttrCols) {
      parts.push(`<text x="${fmt(cols.accessX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Access</text>`);
      parts.push(`<text x="${fmt(cols.resetX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Reset</text>`);
    }
    parts.push(`<text x="${fmt(cols.descX)}" y="${fmt(hdrCy)}" dominant-baseline="central" class="bf-tbl-hdr">Description</text>`);

    t.rows.forEach((row, rIdx) => {
      const swatchFill = row.reserved ? 'url(#bf-rsvd-hatch)' : getBitfieldFill(row.color, options.theme);
      const firstLineCy = row.height <= 30 ? row.y + row.height / 2 : row.y + 14;
      const isLast = rIdx === t.rows.length - 1;
      const dividerColor = isLast ? pal.tblBorder : pal.tblDivider;

      parts.push(`<text x="${fmt(cols.bitsX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="bf-tbl-bits">${escapeXml(row.rangeText)}</text>`);
      parts.push(
        `<rect x="${fmt(cols.fieldSwatchX)}" y="${fmt(firstLineCy - 5)}" width="10" height="10" rx="2" fill="${swatchFill}" stroke="${pal.tblSwatchBorder}" stroke-width="0.8" />`,
      );
      parts.push(
        `<text x="${fmt(cols.fieldNameX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="bf-tbl-name"${row.reserved ? ` fill="${pal.muted}"` : ''}>${escapeXml(row.name)}</text>`,
      );
      if (cols.showAttrCols) {
        const aDecls: string[] = [];
        if (row.attrColor) aDecls.push(`fill:${row.attrColor}`);
        if (row.attrBold) aDecls.push('font-weight:700');
        if (row.attrItalic) aDecls.push('font-style:italic');
        const aFill = row.attrColor ? ` fill="${row.attrColor}"` : '';
        const aStyle = aDecls.length ? ` style="${aDecls.join(';')}"` : '';
        const attrCls = row.reserved && !row.attrColor ? 'bf-tbl-attr-rsvd' : 'bf-tbl-attr';
        parts.push(
          `<text x="${fmt(cols.accessX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="${attrCls}"${aFill}${aStyle}>${escapeXml(row.attr)}</text>`,
        );
        parts.push(
          `<text x="${fmt(cols.resetX)}" y="${fmt(firstLineCy)}" dominant-baseline="central" class="bf-tbl-reset">${escapeXml(row.reset)}</text>`,
        );
      }
      row.descLines.forEach((line, lIdx) => {
        const ly = row.descLines.length === 1 && row.height <= 30 ? row.y + row.height / 2 : row.y + 14 + lIdx * 16;
        parts.push(
          `<text x="${fmt(cols.descX)}" y="${fmt(ly)}" dominant-baseline="central" class="bf-tbl-desc">${escapeXml(line)}</text>`,
        );
      });
      parts.push(`<line x1="${fmt(t.x)}" y1="${fmt(row.y + row.height)}" x2="${fmt(xEnd)}" y2="${fmt(row.y + row.height)}" stroke="${dividerColor}" stroke-width="1" />`);
    });
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}
