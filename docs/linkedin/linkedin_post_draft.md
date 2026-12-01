# LinkedIn Announcement Draft (Do Not Publish Automatically)

I've open-sourced an early pre-release of **Independent Range Combo Chart**, a custom Power BI visual built in TypeScript and D3 to solve a common BI pain point.

### The Problem
In Power BI's built-in *Line and clustered column chart*, all column series share one Y-axis and all line series share one secondary Y-axis. When you combine metrics of vastly different magnitudes — like **Sales (\$125M)**, **Quantity (12,500)**, **Profit Margin (18.75%)**, and **Average Basket (\$1.25M)** — smaller series get flattened into unreadable lines or tiny bars, and you can't configure an independent min/max display range per series.

### What I Built
- **Independent per-series scales & ranges**: Every Column and Line series has its own scale with Auto or Manual min/max, padding, zero-inclusion, and out-of-range clipping/hiding — plus optional shared scale groups when comparison on one axis is desired.
- **Two completely independent dynamic Legends**: Separate **Column legend** and **Line legend** field wells so two disconnected `SWITCH` selector tables can drive multiple Column and Line series simultaneously, with two separate checkbox-style multi-select Legend panels.
- **Standard-style axis controls**: Toggle any or all axes, titles, gridlines, colours, and label density without affecting the underlying series scales.
- **Number formatting, Data Labels & Dynamic Format Strings**: Separate **Column data labels** and **Line data labels** cards, Display Units (`Auto`, `None`, `K`, `M`, `B`, `T`, `Custom`), Decimal Precision (`0–6`), 2D collision detection, and Power BI Dynamic Format String support across labels, axes, and tooltips.

### Current Status & Transparency
- **Implemented & Automated/Browser-Tested**: Core multi-series combo chart, independent range engine, standard axis controls, two independent dynamic Legends, and complete number formatting/data labels (190 automated Vitest tests passing + browser harness verified with synthetic data).
- **Pending**: Power BI Desktop validation (Phase 6) is currently in progress before any stable release or certification.

Explore the code, architecture docs, and roadmap on GitHub:
https://github.com/BehzadGholizadeh/powerbi-independent-range-combo-chart

#PowerBI #PowerBICustomVisual #DataVisualization #BusinessIntelligence #TypeScript #D3js #DataAnalytics
