use crate::error::AppError;
use printpdf::path::PaintMode;
use printpdf::{
    Color, IndirectFontRef, Line, Mm, PdfDocument, PdfDocumentReference, PdfLayerReference, Point,
    Rect, Rgb,
};
use std::io::BufWriter;

pub struct InvoicePdfItem {
    pub description: String,
    pub quantity: i32,
    pub unit_price_cents: i64,
}

pub struct InvoicePdfData {
    pub brand_name: String,
    pub owner_name: String,
    pub owner_email: String,
    pub business_address: Option<String>,
    pub tax_label: Option<String>,
    pub tax_id: Option<String>,
    pub invoice_number: String,
    pub status: String,
    pub currency: String,
    pub client_name: String,
    pub client_company: Option<String>,
    pub client_email: String,
    pub client_address: Option<String>,
    pub issued_at: Option<String>,
    pub due_at: Option<String>,
    pub items: Vec<InvoicePdfItem>,
    pub subtotal_cents: i64,
    pub discount_cents: i64,
    pub discount_label: Option<String>,
    pub tax_bps: i32,
    pub total_cents: i64,
    pub paid_cents: i64,
    pub notes_markdown: Option<String>,
    pub terms_markdown: Option<String>,
}

pub struct PaymentReceiptPdfData {
    pub brand_name: String,
    pub owner_name: String,
    pub owner_email: String,
    pub business_address: Option<String>,
    pub receipt_number: String,
    pub invoice_number: String,
    pub client_name: String,
    pub client_company: Option<String>,
    pub client_email: String,
    pub currency: String,
    pub amount_cents: i64,
    pub method: String,
    pub reference: Option<String>,
    pub paid_at: String,
    pub invoice_total_cents: i64,
    pub total_paid_cents: i64,
    pub notes: Option<String>,
}

pub struct DocumentPdfData {
    pub brand_name: String,
    pub title: String,
    pub doc_type: String,
    pub version: String,
    pub client_name: String,
    pub project_code: String,
    pub project_title: String,
    pub content_markdown: String,
}

const PAGE_W: f32 = 210.0;
const PAGE_H: f32 = 297.0;
const MARGIN_L: f32 = 18.0;
const MARGIN_R: f32 = 192.0;
const CONTENT_W: f32 = MARGIN_R - MARGIN_L;
const MIN_Y: f32 = 24.0;

const REGULAR: &[u8] = include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Regular.ttf");
const BOLD: &[u8] = include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Bold.ttf");
const NEVERA: &[u8] = include_bytes!("../../../assets/fonts/nevera/Nevera-Regular.otf");

fn rgb(r: u8, g: u8, b: u8) -> Color {
    Color::Rgb(Rgb::new(
        f32::from(r) / 255.0,
        f32::from(g) / 255.0,
        f32::from(b) / 255.0,
        None,
    ))
}

fn navy_banner() -> Color {
    rgb(6, 14, 36) // #060E24
}

fn azure_accent() -> Color {
    rgb(0, 127, 255) // #007FFF
}

fn card_bg() -> Color {
    rgb(244, 247, 252) // #F4F7FC
}

fn table_header_bg() -> Color {
    rgb(11, 26, 59) // #0B1A3B
}

fn row_alt_bg() -> Color {
    rgb(248, 250, 253) // #F8FAFD
}

fn border_light() -> Color {
    rgb(218, 226, 238) // #DAE2EE
}

fn h2_blue() -> Color {
    rgb(15, 82, 186) // #0F52BA
}

fn text_dark() -> Color {
    rgb(15, 23, 42) // #0F172A
}

fn text_muted() -> Color {
    rgb(82, 96, 118) // #526076
}

fn balance_bg() -> Color {
    rgb(232, 243, 255) // #E8F3FF
}

fn white() -> Color {
    rgb(255, 255, 255)
}

fn format_cents(cents: i64, currency: &str) -> String {
    let sign = if cents < 0 { "-" } else { "" };
    let abs = cents.abs();
    format!("{sign}{currency} {}.{:02}", abs / 100, abs % 100)
}

fn text_width_mm(text: &str, size: f32, bold: bool) -> Result<f32, AppError> {
    let face = ttf_parser::Face::parse(if bold { BOLD } else { REGULAR }, 0)
        .map_err(|e| AppError::Internal(format!("pdf font: {e:?}")))?;
    let mut width = 0.0;
    for ch in text.chars() {
        let glyph = face.glyph_index(ch).ok_or_else(|| {
            AppError::BadRequest(format!(
                "PDF font does not support character {ch:?}; change it before exporting"
            ))
        })?;
        width += f32::from(face.glyph_hor_advance(glyph).unwrap_or(0))
            / f32::from(face.units_per_em())
            * size
            * 0.3528;
    }
    Ok(width)
}

fn wrap_width(text: &str, size: f32, bold: bool, max_mm: f32) -> Result<Vec<String>, AppError> {
    let face = ttf_parser::Face::parse(if bold { BOLD } else { REGULAR }, 0)
        .map_err(|e| AppError::Internal(format!("pdf font: {e:?}")))?;
    let mut output = Vec::new();
    for paragraph in text.replace('\t', "    ").split('\n') {
        let mut line = String::new();
        let mut width = 0.0;
        for ch in paragraph.trim_end_matches('\r').chars() {
            let glyph = face.glyph_index(ch).ok_or_else(|| {
                AppError::BadRequest(format!(
                    "PDF font does not support character {ch:?}; change it before exporting"
                ))
            })?;
            let advance = f32::from(face.glyph_hor_advance(glyph).unwrap_or(0))
                / f32::from(face.units_per_em())
                * size
                * 0.3528;
            if width + advance > max_mm && !line.is_empty() {
                if let Some(space) = line.rfind(' ') {
                    let tail = line[space + 1..].to_owned();
                    output.push(line[..space].to_owned());
                    line = tail;
                    width = line
                        .chars()
                        .map(|c| {
                            let g = face.glyph_index(c).unwrap();
                            f32::from(face.glyph_hor_advance(g).unwrap_or(0))
                                / f32::from(face.units_per_em())
                                * size
                                * 0.3528
                        })
                        .sum();
                } else {
                    output.push(std::mem::take(&mut line));
                    width = 0.0;
                }
            }
            line.push(ch);
            width += advance;
        }
        output.push(line);
    }
    Ok(output)
}

#[allow(dead_code)]
fn wrap(text: &str, size: f32, bold: bool) -> Result<Vec<String>, AppError> {
    wrap_width(text, size, bold, CONTENT_W)
}

struct Writer {
    doc: PdfDocumentReference,
    layer: PdfLayerReference,
    regular: IndirectFontRef,
    bold: IndirectFontRef,
    brand_font: IndirectFontRef,
    brand: String,
    header_title: String,
    page: usize,
    y: f32,
}

impl Writer {
    fn new(doc_title: &str, brand: &str, header_title: &str) -> Result<Self, AppError> {
        let (doc, page, layer) = PdfDocument::new(doc_title, Mm(PAGE_W), Mm(PAGE_H), "Content");
        let regular = doc
            .add_external_font(std::io::Cursor::new(REGULAR))
            .map_err(|e| AppError::Internal(format!("pdf font: {e}")))?;
        let bold = doc
            .add_external_font(std::io::Cursor::new(BOLD))
            .map_err(|e| AppError::Internal(format!("pdf font: {e}")))?;
        let brand_font = doc
            .add_external_font(std::io::Cursor::new(NEVERA))
            .unwrap_or_else(|_| bold.clone());
        let layer = doc.get_page(page).get_layer(layer);
        let writer = Self {
            doc,
            layer,
            regular,
            bold,
            brand_font,
            brand: brand.to_owned(),
            header_title: header_title.to_owned(),
            page: 1,
            y: 252.0,
        };
        writer.draw_footer()?;
        Ok(writer)
    }

    fn fill_rect(&self, x1: f32, y1: f32, x2: f32, y2: f32, fill: Color) {
        self.layer.set_fill_color(fill);
        let rect = Rect::new(Mm(x1), Mm(y1), Mm(x2), Mm(y2)).with_mode(PaintMode::Fill);
        self.layer.add_rect(rect);
    }

    fn fill_stroke_rect(
        &self,
        x1: f32,
        y1: f32,
        x2: f32,
        y2: f32,
        fill: Color,
        stroke: Color,
        thickness_pt: f32,
    ) {
        self.layer.set_fill_color(fill);
        self.layer.set_outline_color(stroke);
        self.layer.set_outline_thickness(thickness_pt);
        let rect = Rect::new(Mm(x1), Mm(y1), Mm(x2), Mm(y2)).with_mode(PaintMode::FillStroke);
        self.layer.add_rect(rect);
    }

    fn hline(&self, x1: f32, x2: f32, y: f32, thickness_pt: f32, color: Color) {
        self.layer.set_outline_color(color);
        self.layer.set_outline_thickness(thickness_pt);
        let line = Line {
            points: vec![
                (Point::new(Mm(x1), Mm(y)), false),
                (Point::new(Mm(x2), Mm(y)), false),
            ],
            is_closed: false,
        };
        self.layer.add_line(line);
    }

    fn text_at(&self, text: &str, size: f32, bold: bool, x: f32, y: f32, color: Color) {
        self.layer.set_fill_color(color);
        let font = if bold { &self.bold } else { &self.regular };
        self.layer.use_text(text, size, Mm(x), Mm(y), font);
    }

    fn text_right(
        &self,
        text: &str,
        size: f32,
        bold: bool,
        right_x: f32,
        y: f32,
        color: Color,
    ) -> Result<(), AppError> {
        let w = text_width_mm(text, size, bold)?;
        self.text_at(text, size, bold, (right_x - w).max(MARGIN_L), y, color);
        Ok(())
    }

    fn draw_banner(&mut self, left_title: &str, left_sub: Option<&str>, right_badge: &str) -> Result<(), AppError> {
        self.fill_rect(0.0, 263.0, PAGE_W, PAGE_H, navy_banner());
        self.fill_rect(0.0, 261.2, PAGE_W, 263.0, azure_accent());

        self.layer.set_fill_color(white());
        self.layer.use_text(
            left_title.to_uppercase(),
            17.0,
            Mm(MARGIN_L),
            Mm(281.0),
            &self.brand_font,
        );
        if let Some(sub) = left_sub {
            self.text_at(sub, 9.0, false, MARGIN_L, 272.0, rgb(196, 212, 238));
        }
        self.text_right(right_badge, 12.0, true, MARGIN_R, 281.0, white())?;
        self.y = 252.0;
        Ok(())
    }

    fn draw_footer(&self) -> Result<(), AppError> {
        self.hline(MARGIN_L, MARGIN_R, 16.0, 0.5, border_light());
        self.text_at(&self.brand, 8.0, true, MARGIN_L, 10.5, text_muted());
        self.text_right(
            &format!("Page {}", self.page),
            8.0,
            false,
            MARGIN_R,
            10.5,
            text_muted(),
        )?;
        Ok(())
    }

    fn new_page(&mut self) -> Result<(), AppError> {
        let (page, layer) = self.doc.add_page(Mm(PAGE_W), Mm(PAGE_H), "Content");
        self.layer = self.doc.get_page(page).get_layer(layer);
        self.page += 1;

        self.fill_rect(0.0, 284.0, PAGE_W, PAGE_H, navy_banner());
        self.fill_rect(0.0, 282.8, PAGE_W, 284.0, azure_accent());
        self.text_at(&self.header_title, 9.0, true, MARGIN_L, 288.5, white());
        self.draw_footer()?;
        self.y = 274.0;
        Ok(())
    }

    fn ensure_space(&mut self, needed_mm: f32) -> Result<bool, AppError> {
        if self.y - needed_mm < MIN_Y {
            self.new_page()?;
            return Ok(true);
        }
        Ok(false)
    }

    fn write_wrapped(
        &mut self,
        text: &str,
        size: f32,
        bold: bool,
        x: f32,
        max_w: f32,
        color: Color,
    ) -> Result<(), AppError> {
        let step = size * 0.3528 + 1.8;
        for line in wrap_width(text, size, bold, max_w)? {
            self.ensure_space(step)?;
            self.text_at(&line, size, bold, x, self.y, color.clone());
            self.y -= step;
        }
        Ok(())
    }

    fn finish(self) -> Result<Vec<u8>, AppError> {
        let mut buf = BufWriter::new(Vec::new());
        self.doc
            .save(&mut buf)
            .map_err(|e| AppError::Internal(format!("pdf save: {e}")))?;
        buf.into_inner()
            .map_err(|e| AppError::Internal(format!("pdf buffer: {e}")))
    }
}

fn draw_invoice_table_header(w: &Writer, y_top: f32) -> Result<f32, AppError> {
    let h = 8.0;
    w.fill_rect(MARGIN_L, y_top - h, MARGIN_R, y_top, table_header_bg());
    let text_y = y_top - 5.4;
    w.text_at("DESCRIPTION", 8.0, true, MARGIN_L + 3.0, text_y, white());
    w.text_right("QTY", 8.0, true, 134.0, text_y, white())?;
    w.text_right("UNIT PRICE", 8.0, true, 162.0, text_y, white())?;
    w.text_right("AMOUNT", 8.0, true, MARGIN_R - 3.0, text_y, white())?;
    Ok(y_top - h)
}

pub fn generate_invoice_pdf(data: &InvoicePdfData) -> Result<Vec<u8>, AppError> {
    let header_title = format!("{}  |  Invoice {}", data.brand_name, data.invoice_number);
    let mut w = Writer::new(&header_title, &data.brand_name, &header_title)?;
    let subtitle = format!("{}  |  {}", data.owner_name, data.owner_email);
    w.draw_banner(
        &data.brand_name,
        Some(&subtitle),
        &format!("INVOICE {}", data.invoice_number),
    )?;

    // Build metadata columns for the #F4F7FC card
    let mut left_lines: Vec<(String, bool, Color)> = vec![
        ("BILL TO".into(), true, azure_accent()),
        (data.client_name.clone(), true, text_dark()),
    ];
    if let Some(company) = &data.client_company {
        for l in wrap_width(company, 9.0, false, 78.0)? {
            left_lines.push((l, false, text_muted()));
        }
    }
    for l in wrap_width(&data.client_email, 9.0, false, 78.0)? {
        left_lines.push((l, false, text_muted()));
    }
    if let Some(address) = &data.client_address {
        for l in wrap_width(address, 8.5, false, 78.0)? {
            left_lines.push((l, false, text_muted()));
        }
    }

    let mut right_lines: Vec<(String, bool, Color)> = vec![
        ("INVOICE DETAILS".into(), true, azure_accent()),
        (format!("Status: {}", data.status), true, text_dark()),
        (
            format!("Issued: {}", data.issued_at.as_deref().unwrap_or("-")),
            false,
            text_muted(),
        ),
        (
            format!("Due: {}", data.due_at.as_deref().unwrap_or("-")),
            false,
            text_muted(),
        ),
    ];
    if let Some(addr) = &data.business_address {
        for l in wrap_width(addr, 8.5, false, 74.0)? {
            right_lines.push((l, false, text_muted()));
        }
    }
    if let (Some(label), Some(id)) = (&data.tax_label, &data.tax_id) {
        right_lines.push((format!("{label}: {id}"), false, text_muted()));
    }

    let row_count = left_lines.len().max(right_lines.len());
    let card_h = (row_count as f32 * 4.8) + 8.0;
    let card_top = w.y;
    let card_bottom = card_top - card_h;
    w.fill_stroke_rect(
        MARGIN_L,
        card_bottom,
        MARGIN_R,
        card_top,
        card_bg(),
        border_light(),
        0.5,
    );

    for (idx, (txt, is_bold, col)) in left_lines.iter().enumerate() {
        let size = if idx == 0 { 7.5 } else { 9.0 };
        w.text_at(txt, size, *is_bold, MARGIN_L + 4.0, card_top - 5.5 - idx as f32 * 4.8, col.clone());
    }
    for (idx, (txt, is_bold, col)) in right_lines.iter().enumerate() {
        let size = if idx == 0 { 7.5 } else { 9.0 };
        w.text_at(txt, size, *is_bold, 110.0, card_top - 5.5 - idx as f32 * 4.8, col.clone());
    }

    w.y = card_bottom - 8.0;
    w.y = draw_invoice_table_header(&w, w.y)?;

    // Table rows
    for (index, item) in data.items.iter().enumerate() {
        let desc_lines = wrap_width(&item.description, 9.5, false, 98.0)?;
        let line_count = desc_lines.len().max(1);
        let row_h = (line_count as f32 * 4.6) + 4.2;

        if w.ensure_space(row_h)? {
            w.y = draw_invoice_table_header(&w, w.y)?;
        }

        let row_top = w.y;
        let row_bottom = row_top - row_h;
        if index % 2 == 1 {
            w.fill_rect(MARGIN_L, row_bottom, MARGIN_R, row_top, row_alt_bg());
        }
        w.hline(MARGIN_L, MARGIN_R, row_bottom, 0.4, border_light());

        for (li, line) in desc_lines.iter().enumerate() {
            w.text_at(
                line,
                9.5,
                false,
                MARGIN_L + 3.0,
                row_top - 5.0 - li as f32 * 4.6,
                text_dark(),
            );
        }

        let line_total = i64::from(item.quantity)
            .checked_mul(item.unit_price_cents)
            .ok_or_else(|| AppError::BadRequest("invoice amount overflow".into()))?;
        let num_y = row_top - 5.0;
        w.text_right(&item.quantity.to_string(), 9.5, false, 134.0, num_y, text_dark())?;
        w.text_right(
            &format_cents(item.unit_price_cents, &data.currency),
            9.5,
            false,
            162.0,
            num_y,
            text_dark(),
        )?;
        w.text_right(
            &format_cents(line_total, &data.currency),
            9.5,
            true,
            MARGIN_R - 3.0,
            num_y,
            text_dark(),
        )?;

        w.y = row_bottom;
    }

    // Summary box
    let has_discount = data.discount_cents > 0;
    let has_partial = data.paid_cents > 0;
    let summary_h = 24.0 + if has_discount { 6.0 } else { 0.0 } + if has_partial { 16.0 } else { 0.0 };
    w.y -= 6.0;
    w.ensure_space(summary_h + 4.0)?;

    let box_x1 = 114.0;
    let box_x2 = MARGIN_R;
    let box_top = w.y;
    let mut sy = box_top - 4.5;

    w.text_at("Subtotal", 9.5, false, box_x1, sy, text_muted());
    w.text_right(
        &format_cents(data.subtotal_cents, &data.currency),
        9.5,
        false,
        box_x2 - 2.0,
        sy,
        text_dark(),
    )?;
    sy -= 5.5;

    if has_discount {
        let label = match data.discount_label.as_deref().map(str::trim) {
            Some(l) if !l.is_empty() => format!("Discount ({l})"),
            _ => "Discount".to_string(),
        };
        w.text_at(&label, 9.5, false, box_x1, sy, h2_blue());
        w.text_right(
            &format!("- {}", format_cents(data.discount_cents, &data.currency)),
            9.5,
            false,
            box_x2 - 2.0,
            sy,
            h2_blue(),
        )?;
        sy -= 5.5;
    }

    let taxable_cents = (data.subtotal_cents - data.discount_cents).max(0);
    let tax_amount_cents = (data.total_cents - taxable_cents).max(0);

    w.text_at(
        &format!(
            "{} ({:.2}%)",
            data.tax_label.as_deref().unwrap_or("Tax"),
            f64::from(data.tax_bps) / 100.0
        ),
        9.5,
        false,
        box_x1,
        sy,
        text_muted(),
    );
    w.text_right(
        &format_cents(tax_amount_cents, &data.currency),
        9.5,
        false,
        box_x2 - 2.0,
        sy,
        text_dark(),
    )?;
    sy -= 3.5;
    w.hline(box_x1, box_x2, sy, 0.6, border_light());
    sy -= 5.5;

    w.text_at("Total", 11.0, true, box_x1, sy, text_dark());
    w.text_right(
        &format_cents(data.total_cents, &data.currency),
        11.0,
        true,
        box_x2 - 2.0,
        sy,
        text_dark(),
    )?;

    if has_partial {
        sy -= 6.0;
        w.text_at("Amount Paid", 9.5, true, box_x1, sy, h2_blue());
        w.text_right(
            &format!("- {}", format_cents(data.paid_cents, &data.currency)),
            9.5,
            true,
            box_x2 - 2.0,
            sy,
            h2_blue(),
        )?;
        sy -= 3.5;

        let bal_top = sy;
        let bal_bottom = bal_top - 9.5;
        let balance_cents = (data.total_cents - data.paid_cents).max(0);
        w.fill_stroke_rect(
            box_x1 - 2.0,
            bal_bottom,
            box_x2,
            bal_top,
            balance_bg(),
            azure_accent(),
            0.8,
        );
        w.fill_rect(box_x1 - 2.0, bal_bottom, box_x1 - 0.5, bal_top, azure_accent());
        w.text_at("Balance Due", 11.0, true, box_x1 + 1.5, bal_top - 6.3, navy_banner());
        w.text_right(
            &format_cents(balance_cents, &data.currency),
            11.0,
            true,
            box_x2 - 2.0,
            bal_top - 6.3,
            navy_banner(),
        )?;
        w.y = bal_bottom - 8.0;
    } else {
        w.y = sy - 8.0;
    }

    if let Some(notes) = &data.notes_markdown {
        if !notes.trim().is_empty() {
            w.ensure_space(16.0)?;
            w.text_at(
                "COMPLIMENTARY SERVICES & CONDITIONS",
                9.0,
                true,
                MARGIN_L,
                w.y,
                h2_blue(),
            );
            w.y -= 2.5;
            w.hline(MARGIN_L, MARGIN_R, w.y, 0.8, azure_accent());
            w.y -= 5.0;
            w.write_wrapped(notes, 9.0, false, MARGIN_L, CONTENT_W, text_dark())?;
            w.y -= 4.0;
        }
    }

    if let Some(terms) = &data.terms_markdown {
        if !terms.trim().is_empty() {
            w.ensure_space(16.0)?;
            w.text_at("TERMS & CONDITIONS", 9.0, true, MARGIN_L, w.y, h2_blue());
            w.y -= 2.5;
            w.hline(MARGIN_L, MARGIN_R, w.y, 0.8, azure_accent());
            w.y -= 5.0;
            w.write_wrapped(terms, 9.0, false, MARGIN_L, CONTENT_W, text_muted())?;
        }
    }

    w.finish()
}

pub fn generate_document_pdf(data: &DocumentPdfData) -> Result<Vec<u8>, AppError> {
    let header_title = format!("{}  |  {}  |  {}", data.brand_name, data.doc_type, data.version);
    let mut w = Writer::new(&header_title, &data.brand_name, &header_title)?;
    let subtitle = format!("{}  |  Version {}", data.doc_type, data.version);
    w.draw_banner(&data.brand_name, Some(&subtitle), &data.project_code)?;

    // Metadata card
    let title_lines = wrap_width(&data.title, 14.0, true, CONTENT_W - 8.0)?;
    let meta_line = format!(
        "Client: {}   |   Project: {} ({})",
        data.client_name, data.project_title, data.project_code
    );
    let meta_lines = wrap_width(&meta_line, 9.5, false, CONTENT_W - 8.0)?;

    let card_h = (title_lines.len() as f32 * 6.2) + (meta_lines.len() as f32 * 4.8) + 8.0;
    let card_top = w.y;
    let card_bottom = card_top - card_h;
    w.fill_stroke_rect(
        MARGIN_L,
        card_bottom,
        MARGIN_R,
        card_top,
        card_bg(),
        border_light(),
        0.5,
    );
    w.fill_rect(MARGIN_L, card_bottom, MARGIN_L + 1.5, card_top, azure_accent());

    let mut cy = card_top - 6.5;
    for l in &title_lines {
        w.text_at(l, 14.0, true, MARGIN_L + 5.0, cy, navy_banner());
        cy -= 6.2;
    }
    cy -= 1.0;
    for l in &meta_lines {
        w.text_at(l, 9.5, false, MARGIN_L + 5.0, cy, text_muted());
        cy -= 4.8;
    }

    w.y = card_bottom - 8.0;

    for raw_line in data.content_markdown.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            w.y -= 3.2;
            continue;
        }

        if let Some(h1) = trimmed.strip_prefix("# ") {
            w.y -= 2.0;
            w.ensure_space(14.0)?;
            w.write_wrapped(h1.trim(), 13.0, true, MARGIN_L, CONTENT_W, navy_banner())?;
            w.y += 1.5;
            w.hline(MARGIN_L, MARGIN_R, w.y, 1.0, azure_accent());
            w.y -= 4.5;
        } else if let Some(h2) = trimmed.strip_prefix("## ") {
            w.y -= 1.5;
            w.ensure_space(10.0)?;
            w.write_wrapped(h2.trim(), 11.0, true, MARGIN_L, CONTENT_W, h2_blue())?;
            w.y -= 1.0;
        } else if let Some(h3) = trimmed.strip_prefix("### ") {
            w.y -= 1.0;
            w.ensure_space(8.0)?;
            w.write_wrapped(h3.trim(), 10.0, true, MARGIN_L, CONTENT_W, table_header_bg())?;
            w.y -= 0.5;
        } else if let Some(bullet) = trimmed
            .strip_prefix("- ")
            .or_else(|| trimmed.strip_prefix("* "))
            .or_else(|| trimmed.strip_prefix("• "))
        {
            w.ensure_space(6.0)?;
            w.text_at("-", 9.5, true, MARGIN_L + 2.5, w.y, azure_accent());
            w.write_wrapped(bullet.trim(), 9.5, false, MARGIN_L + 7.0, CONTENT_W - 7.0, text_dark())?;
        } else {
            w.write_wrapped(trimmed, 9.5, false, MARGIN_L, CONTENT_W, text_dark())?;
        }
    }

    w.finish()
}

pub fn generate_payment_receipt_pdf(data: &PaymentReceiptPdfData) -> Result<Vec<u8>, AppError> {
    let header_title = format!(
        "{}  |  Payment Receipt {}",
        data.brand_name, data.receipt_number
    );
    let mut w = Writer::new(&header_title, &data.brand_name, &header_title)?;
    w.draw_banner(
        &data.brand_name,
        Some("OFFICIAL PAYMENT RECEIPT"),
        &data.receipt_number,
    )?;

    // Two-column Receipt & Client Card
    let card_top = w.y;
    let card_bottom = card_top - 42.0;
    w.fill_stroke_rect(
        MARGIN_L,
        card_bottom,
        MARGIN_R,
        card_top,
        card_bg(),
        border_light(),
        0.5,
    );

    let mut ly = card_top - 5.5;
    w.text_at("RECEIVED FROM", 7.5, true, MARGIN_L + 4.0, ly, h2_blue());
    ly -= 5.0;
    w.text_at(&data.client_name, 10.5, true, MARGIN_L + 4.0, ly, text_dark());
    ly -= 4.5;
    if let Some(company) = &data.client_company {
        w.text_at(company, 9.0, false, MARGIN_L + 4.0, ly, text_muted());
        ly -= 4.2;
    }
    w.text_at(&data.client_email, 9.0, false, MARGIN_L + 4.0, ly, text_muted());

    let col2 = 110.0;
    let mut ry = card_top - 5.5;
    w.text_at("PAYMENT DETAILS", 7.5, true, col2, ry, h2_blue());
    ry -= 5.0;
    w.text_at(
        &format!("Invoice Ref: {}", data.invoice_number),
        9.5,
        true,
        col2,
        ry,
        text_dark(),
    );
    ry -= 4.5;
    w.text_at(&format!("Paid At: {}", data.paid_at), 9.0, false, col2, ry, text_muted());
    ry -= 4.5;
    w.text_at(&format!("Method: {}", data.method), 9.0, false, col2, ry, text_muted());
    ry -= 4.5;
    w.text_at(
        &format!(
            "Reference: {}",
            data.reference.as_deref().filter(|s| !s.trim().is_empty()).unwrap_or("—")
        ),
        9.0,
        false,
        col2,
        ry,
        text_muted(),
    );

    w.y = card_bottom - 10.0;

    // Highlighted Amount Received Banner
    let amt_top = w.y;
    let amt_bottom = amt_top - 16.0;
    w.fill_stroke_rect(
        MARGIN_L,
        amt_bottom,
        MARGIN_R,
        amt_top,
        balance_bg(),
        azure_accent(),
        0.9,
    );
    w.fill_rect(MARGIN_L, amt_bottom, MARGIN_L + 2.0, amt_top, azure_accent());
    w.text_at("AMOUNT RECEIVED", 10.0, true, MARGIN_L + 6.0, amt_top - 9.8, navy_banner());
    w.text_right(
        &format_cents(data.amount_cents, &data.currency),
        14.0,
        true,
        MARGIN_R - 5.0,
        amt_top - 10.2,
        navy_banner(),
    )?;

    w.y = amt_bottom - 10.0;

    // Invoice Balance Summary
    let balance = (data.invoice_total_cents - data.total_paid_cents).max(0);
    w.text_at("INVOICE BALANCE SUMMARY", 8.5, true, MARGIN_L, w.y, h2_blue());
    w.y -= 2.5;
    w.hline(MARGIN_L, MARGIN_R, w.y, 0.7, border_light());
    w.y -= 6.0;

    w.text_at("Invoice Total", 9.5, false, MARGIN_L, w.y, text_muted());
    w.text_right(
        &format_cents(data.invoice_total_cents, &data.currency),
        9.5,
        true,
        MARGIN_R,
        w.y,
        text_dark(),
    )?;
    w.y -= 5.5;

    w.text_at("Total Paid to Date", 9.5, false, MARGIN_L, w.y, text_muted());
    w.text_right(
        &format_cents(data.total_paid_cents, &data.currency),
        9.5,
        true,
        MARGIN_R,
        w.y,
        h2_blue(),
    )?;
    w.y -= 5.5;

    w.text_at("Remaining Balance Due", 10.0, true, MARGIN_L, w.y, text_dark());
    w.text_right(
        &format_cents(balance, &data.currency),
        10.0,
        true,
        MARGIN_R,
        w.y,
        if balance == 0 { h2_blue() } else { text_dark() },
    )?;
    w.y -= 10.0;

    if let Some(notes) = &data.notes {
        if !notes.trim().is_empty() {
            w.text_at("PAYMENT NOTES", 8.5, true, MARGIN_L, w.y, h2_blue());
            w.y -= 2.5;
            w.hline(MARGIN_L, MARGIN_R, w.y, 0.6, border_light());
            w.y -= 5.0;
            w.write_wrapped(notes, 9.0, false, MARGIN_L, CONTENT_W, text_muted())?;
            w.y -= 6.0;
        }
    }

    w.text_at(
        &format!("Issued by {} ({})", data.owner_name, data.owner_email),
        8.5,
        false,
        MARGIN_L,
        w.y,
        text_muted(),
    );
    if let Some(addr) = &data.business_address {
        w.y -= 4.2;
        w.text_at(addr, 8.5, false, MARGIN_L, w.y, text_muted());
    }

    w.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_valid_invoice_pdf_header() {
        let bytes = generate_invoice_pdf(&InvoicePdfData {
            brand_name: "Peryton".into(),
            owner_name: "Alex".into(),
            owner_email: "alex@peryton.app".into(),
            business_address: None,
            tax_label: Some("GST".into()),
            tax_id: Some("22ABCDE1234F1Z5".into()),
            invoice_number: "PRY-2026-001".into(),
            status: "SENT".into(),
            currency: "USD".into(),
            client_name: "Acme Corp".into(),
            client_company: Some("Acme".into()),
            client_email: "billing@acme.test".into(),
            client_address: None,
            issued_at: Some("2026-12-23".into()),
            due_at: Some("2027-01-07".into()),
            items: vec![InvoicePdfItem {
                description: "Backend API".into(),
                quantity: 1,
                unit_price_cents: 250_000,
            }],
            subtotal_cents: 250_000,
            discount_cents: 25_000,
            discount_label: Some("Loyalty".into()),
            tax_bps: 1800,
            total_cents: 265_500,
            paid_cents: 100_000,
            notes_markdown: Some("Complimentary 30-day bug-fix support and SSL setup.".into()),
            terms_markdown: Some("Net 15 days.".into()),
        })
        .unwrap();

        assert!(bytes.starts_with(b"%PDF-"));
    }

    #[test]
    fn generates_valid_payment_receipt_pdf_header() {
        let bytes = generate_payment_receipt_pdf(&PaymentReceiptPdfData {
            brand_name: "Peryton".into(),
            owner_name: "Alex".into(),
            owner_email: "alex@peryton.app".into(),
            business_address: Some("Remote".into()),
            receipt_number: "RCPT-PRY-2026-001".into(),
            invoice_number: "PRY-2026-001".into(),
            client_name: "Acme Corp".into(),
            client_company: Some("Acme".into()),
            client_email: "billing@acme.test".into(),
            currency: "USD".into(),
            amount_cents: 100_000,
            method: "BANK".into(),
            reference: Some("TXN-9981".into()),
            paid_at: "2026-12-24".into(),
            invoice_total_cents: 265_500,
            total_paid_cents: 100_000,
            notes: Some("First milestone deposit".into()),
        })
        .unwrap();

        assert!(bytes.starts_with(b"%PDF-"));
    }

    #[test]
    fn generates_valid_document_pdf_with_markdown() {
        let bytes = generate_document_pdf(&DocumentPdfData {
            brand_name: "Peryton".into(),
            title: "Product Requirements Document".into(),
            doc_type: "REQUIREMENTS".into(),
            version: "1.0".into(),
            client_name: "Acme Corp".into(),
            project_code: "ACME-01".into(),
            project_title: "Customer Portal".into(),
            content_markdown: "# Overview\n\n## Goals\n- Fast onboarding\n* Secure vault\n• Clean PDF output\n\n### Notes\nAll systems operational.".into(),
        })
        .unwrap();

        assert!(bytes.starts_with(b"%PDF-"));
    }

    #[test]
    fn nevera_font_loads_in_pdf() {
        let (doc, _, _) = PdfDocument::new("Test", Mm(210.0), Mm(297.0), "Content");
        let res = doc.add_external_font(std::io::Cursor::new(NEVERA));
        assert!(res.is_ok(), "Nevera failed to load: {:?}", res.err());
    }
}
