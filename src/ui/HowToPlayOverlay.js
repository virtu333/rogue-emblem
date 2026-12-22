import { ReferenceMenu } from './ReferenceMenu.js';
import { hasDOMHost } from '../utils/domUI.js';
import { UI_PALETTE, UI_HEX, applyTextResolution } from '../utils/uiStyles.js';
import { inputHint } from '../utils/inputHint.js';
// HowToPlayOverlay — the guide from the Title Screen: four pages of short paragraphs, read
// as a reference menu (no search: four pages need none). Without a DOM host it falls back to
// a canvas panel that pages through them. Depth 500-502.

import { HOW_TO_PLAY_PAGES, howToPlayParagraphText } from '../data/helpContent.js';
import { consumeEscEvent } from '../utils/escPriority.js';
import { pushOverlay, removeOverlay, isTopOverlay } from '../utils/overlayStack.js';

const DEPTH_BG = 500;
const DEPTH_PANEL = 501;
const DEPTH_UI = 502;

/** The guide's pages as reference entries: whole paragraphs, worded for the input in use. */
export function howToPlayEntries(scene) {
  return HOW_TO_PLAY_PAGES.map((page) => ({
    name: inputHint(scene, page.title, page.mobileTitle ?? page.title),
    summary: page.summary,
    lines: page.paragraphs.map((p) => inputHint(scene, p.text, p.mobileText ?? p.text)),
    leads: page.paragraphs.map((p) => p.lead ?? null),
    prose: true,
  }));
}

export class HowToPlayOverlay {
  constructor(scene, onClose) {
    this.scene = scene;
    this.onClose = onClose;
    this.objects = [];
    this.visible = false;
    this.currentPage = 0;
    this.escKey = null;
    this.leftKey = null;
    this.rightKey = null;
    this._mobileContextPushed = false;
  }

  show() {
    this.hide();
    this.visible = true;
    if (hasDOMHost()) {
      this.domMenu = new ReferenceMenu(
        this.scene,
        'How to play',
        [{ label: 'Guide' }],
        () => howToPlayEntries(this.scene),
        () => this.hide(),
        { search: false },
      );
      return;
    }
    this._draw();

    // Keyboard nav (ESC only acts while top of the scene's overlay stack)
    this._overlayToken = pushOverlay(this.scene, {
      name: 'how_to_play',
      onCancel: (event) => {
        this._onEsc(null, event);
        return true;
      },
    });
    this.escKey = this.scene.input.keyboard.addKey('ESC');
    this.escKey.on('down', this._onEsc, this);
    this.leftKey = this.scene.input.keyboard.addKey('LEFT');
    this.leftKey.on('down', this._onLeft, this);
    this.rightKey = this.scene.input.keyboard.addKey('RIGHT');
    this.rightKey.on('down', this._onRight, this);

    // Mobile overlay tab navigation
    const game = this.scene?.game;
    if (game?.events) {
      this._mobileContextToken = Symbol('mobile-context');
      game.events.emit('mobile:pushContext', {
        context: 'overlay_tabs',
        token: this._mobileContextToken,
      });
      this._mobileContextPushed = true;
      this._mobilePrev = () => this._onLeft();
      this._mobileNext = () => this._onRight();
      game.events.on('mobile:prevTab', this._mobilePrev);
      game.events.on('mobile:nextTab', this._mobileNext);
    }

    // Guard against scene shutdown while overlay is open
    if (!this._shutdownBound && this.scene?.events?.on) {
      this._shutdownBound = true;
      this.scene.events.on('shutdown', () => {
        const g = this.scene?.game;
        if (g?.events) {
          if (this._mobilePrev) g.events.off('mobile:prevTab', this._mobilePrev);
          if (this._mobileNext) g.events.off('mobile:nextTab', this._mobileNext);
          this._mobilePrev = null;
          this._mobileNext = null;
          if (this._mobileContextPushed) {
            this._mobileContextPushed = false;
            g.events.emit('mobile:popContext', { token: this._mobileContextToken });
            this._mobileContextToken = null;
          }
        }
      });
    }
  }

  _onEsc(_key, event) {
    if (!isTopOverlay(this.scene, this._overlayToken)) return;
    if (!consumeEscEvent(this.scene, event)) return;
    this.hide();
  }

  _onLeft() {
    if (this.currentPage > 0) {
      this.currentPage--;
      this._draw();
    }
  }

  _onRight() {
    if (this.currentPage < HOW_TO_PLAY_PAGES.length - 1) {
      this.currentPage++;
      this._draw();
    }
  }

  _draw() {
    for (const obj of this.objects) obj.destroy();
    this.objects = [];

    const cx = this.scene.cameras.main.centerX;
    const cy = this.scene.cameras.main.centerY;
    const panelW = 580;
    const panelH = 420;
    const left = cx - panelW / 2;
    const top = cy - panelH / 2;
    const pages = HOW_TO_PLAY_PAGES;
    const page = pages[this.currentPage];

    // Dark background
    const bg = this.scene.add
      .rectangle(cx, cy, 640, 480, 0x000000, 0.85)
      .setDepth(DEPTH_BG)
      .setInteractive();
    this.objects.push(bg);

    // Panel
    const panel = this.scene.add
      .rectangle(cx, cy, panelW, panelH, UI_HEX.panel, 1)
      .setDepth(DEPTH_PANEL)
      .setStrokeStyle(2, UI_HEX.line);
    this.objects.push(panel);

    // Title
    const title = applyTextResolution(
      this.scene.add.text(left + 20, top + 16, 'HOW TO PLAY', {
        fontFamily: 'Arial',
        fontSize: '16px',
        color: UI_PALETTE.accent,
        fontStyle: 'bold',
      }),
    ).setDepth(DEPTH_UI);
    this.objects.push(title);

    // Close button [X]
    const closeBtn = applyTextResolution(
      this.scene.add.text(left + panelW - 20, top + 16, '[X]', {
        fontFamily: 'Arial',
        fontSize: '14px',
        color: UI_PALETTE.muted,
      }),
    )
      .setOrigin(1, 0)
      .setDepth(DEPTH_UI)
      .setInteractive({ useHandCursor: true });
    closeBtn.on('pointerover', () => closeBtn.setColor(UI_PALETTE.accent));
    closeBtn.on('pointerout', () => closeBtn.setColor(UI_PALETTE.muted));
    closeBtn.on('pointerdown', () => this.hide());
    this.objects.push(closeBtn);

    // Divider
    const divider = this.scene.add.graphics().setDepth(DEPTH_UI);
    divider.lineStyle(1, UI_HEX.line);
    divider.beginPath();
    divider.moveTo(left + 15, top + 40);
    divider.lineTo(left + panelW - 15, top + 40);
    divider.strokePath();
    this.objects.push(divider);

    // Section title
    const contentY = top + 55;
    const sectionTitle = applyTextResolution(
      this.scene.add.text(
        left + 25,
        contentY,
        inputHint(this.scene, page.title, page.mobileTitle ?? page.title),
        {
          fontFamily: 'Arial',
          fontSize: '14px',
          color: UI_PALETTE.accent,
          fontStyle: 'bold',
        },
      ),
    ).setDepth(DEPTH_UI);
    this.objects.push(sectionTitle);

    // Content: whole paragraphs, wrapped to the panel.
    let y = contentY + 30;
    for (const paragraph of page.paragraphs) {
      const text = applyTextResolution(
        this.scene.add.text(
          left + 25,
          y,
          inputHint(
            this.scene,
            howToPlayParagraphText(paragraph),
            howToPlayParagraphText(paragraph, true),
          ),
          {
            fontFamily: 'Arial',
            fontSize: '11px',
            color: UI_PALETTE.text,
            lineSpacing: 3,
            wordWrap: { width: panelW - 50 },
          },
        ),
      ).setDepth(DEPTH_UI);
      this.objects.push(text);
      y += text.height + 8;
    }

    // Bottom navigation
    const navY = top + panelH - 35;

    // Prev button
    if (this.currentPage > 0) {
      const prevBtn = applyTextResolution(
        this.scene.add.text(cx - 100, navY, '\u25C0 Prev', {
          fontFamily: 'Arial',
          fontSize: '12px',
          color: UI_PALETTE.muted,
          backgroundColor: UI_PALETTE.raised,
          padding: { x: 10, y: 4 },
        }),
      )
        .setOrigin(0.5)
        .setDepth(DEPTH_UI)
        .setInteractive({ useHandCursor: true });
      prevBtn.on('pointerover', () => prevBtn.setColor(UI_PALETTE.accent));
      prevBtn.on('pointerout', () => prevBtn.setColor(UI_PALETTE.muted));
      prevBtn.on('pointerdown', () => {
        this.currentPage--;
        this._draw();
      });
      this.objects.push(prevBtn);
    }

    // Page indicator
    const pageInd = applyTextResolution(
      this.scene.add.text(cx, navY, `Page ${this.currentPage + 1}/${pages.length}`, {
        fontFamily: 'Arial',
        fontSize: '10px',
        color: UI_PALETTE.muted,
      }),
    )
      .setOrigin(0.5)
      .setDepth(DEPTH_UI);
    this.objects.push(pageInd);

    // Next button
    if (this.currentPage < pages.length - 1) {
      const nextBtn = applyTextResolution(
        this.scene.add.text(cx + 100, navY, 'Next \u25B6', {
          fontFamily: 'Arial',
          fontSize: '12px',
          color: UI_PALETTE.muted,
          backgroundColor: UI_PALETTE.raised,
          padding: { x: 10, y: 4 },
        }),
      )
        .setOrigin(0.5)
        .setDepth(DEPTH_UI)
        .setInteractive({ useHandCursor: true });
      nextBtn.on('pointerover', () => nextBtn.setColor(UI_PALETTE.accent));
      nextBtn.on('pointerout', () => nextBtn.setColor(UI_PALETTE.muted));
      nextBtn.on('pointerdown', () => {
        this.currentPage++;
        this._draw();
      });
      this.objects.push(nextBtn);
    }
  }

  hide() {
    this.domMenu?.destroy();
    this.domMenu = null;
    const wasVisible = this.visible;
    const game = this.scene?.game;
    if (game?.events) {
      if (this._mobilePrev) game.events.off('mobile:prevTab', this._mobilePrev);
      if (this._mobileNext) game.events.off('mobile:nextTab', this._mobileNext);
      this._mobilePrev = null;
      this._mobileNext = null;
      if (this._mobileContextPushed) {
        this._mobileContextPushed = false;
        game.events.emit('mobile:popContext', { token: this._mobileContextToken });
        this._mobileContextToken = null;
      }
    }
    if (this.escKey) {
      this.escKey.off('down', this._onEsc, this);
      this.escKey = null;
    }
    removeOverlay(this.scene, this._overlayToken);
    this._overlayToken = null;
    if (this.leftKey) {
      this.leftKey.off('down', this._onLeft, this);
      this.leftKey = null;
    }
    if (this.rightKey) {
      this.rightKey.off('down', this._onRight, this);
      this.rightKey = null;
    }
    for (const obj of this.objects) obj.destroy();
    this.objects = [];
    this.visible = false;
    if (wasVisible && this.onClose) this.onClose();
  }
}
