const fs = require('node:fs');
const path = 'apps/api/src/pdf.rs';
let s = fs.readFileSync(path, 'utf8');
s = s.replace('use printpdf::{BuiltinFont, Mm, PdfDocument};','use printpdf::{IndirectFontRef, Mm, PdfDocument, PdfDocumentReference, PdfLayerReference};');
const start = s.indexOf('pub fn generate_invoice_pdf');
const end = s.indexOf('#[cfg(test)]');
const replacement = String.raw`
const REGULAR: &[u8] = include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Regular.ttf");
const BOLD: &[u8] = include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Bold.ttf");

struct Writer {
    doc: PdfDocumentReference,
    layer: PdfLayerReference,
    regular: IndirectFontRef,
    bold: IndirectFontRef,
    title: String,
    page: usize,
    y: f32,
}

impl Writer {
    fn new(title: String) -> Result<Self, AppError> {
        let (doc, page, layer) = PdfDocument::new(&title, Mm(210.0), Mm(297.0), "Content");
        let regular = doc.add_external_font(std::io::Cursor::new(REGULAR))
            .map_err(|e| AppError::Internal(format!("pdf font: {e}")))?;
        let bold = doc.add_external_font(std::io::Cursor::new(BOLD))
            .map_err(|e| AppError::Internal(format!("pdf font: {e}")))?;
        let layer = doc.get_page(page).get_layer(layer);
        let mut writer = Self { doc, layer, regular, bold, title, page: 1, y: 270.0 };
        writer.header()?;
        Ok(writer)
    }

    fn header(&mut self) -> Result<(), AppError> {
        // Headers wrap too; user-provided invoice numbers and titles need not be short.
        self.y = 280.0;
        for line in wrap(&self.title, 9.0, true)? {
            self.layer.use_text(line, 9.0, Mm(20.0), Mm(self.y), &self.bold);
            self.y -= 5.0;
        }
        self.layer.use_text(format!("Page {}", self.page), 8.0, Mm(170.0), Mm(12.0), &self.regular);
        self.y -= 6.0;
        Ok(())
    }

    fn line(&mut self, text: &str, size: f32, bold: bool) -> Result<(), AppError> {
        for line in wrap(text, size, bold)? {
            if self.y < 24.0 {
                let (page, layer) = self.doc.add_page(Mm(210.0), Mm(297.0), "Content");
                self.layer = self.doc.get_page(page).get_layer(layer);
                self.page += 1;
                self.header()?;
            }
            let font = if bold { &self.bold } else { &self.regular };
            self.layer.use_text(line, size, Mm(20.0), Mm(self.y), font);
            self.y -= size * 0.3528 + 2.0;
        }
        Ok(())
    }

    fn finish(self) -> Result<Vec<u8>, AppError> {
        let mut buf = BufWriter::new(Vec::new());
        self.doc.save(&mut buf).map_err(|e| AppError::Internal(format!("pdf save: {e}")))?;
        buf.into_inner().map_err(|e| AppError::Internal(format!("pdf buffer: {e}")))
    }
}

fn wrap(text: &str, size: f32, bold: bool) -> Result<Vec<String>, AppError> {
    let face = ttf_parser::Face::parse(if bold { BOLD } else { REGULAR }, 0)
        .map_err(|e| AppError::Internal(format!("pdf font: {e:?}")))?;
    let mut output = Vec::new();
    for paragraph in text.replace('\t', "    ").split('\n') {
        let mut line = String::new();
        let mut width = 0.0;
        for ch in paragraph.trim_end_matches('\r').chars() {
            let glyph = face.glyph_index(ch).ok_or_else(|| AppError::BadRequest(
                format!("PDF font does not support character {ch:?}; change it before exporting")))?;
            let advance = f32::from(face.glyph_hor_advance(glyph).unwrap_or(0))
                / f32::from(face.units_per_em()) * size * 0.3528;
            if width + advance > 169.0 && !line.is_empty() {
                // Prefer the last word boundary; long identifiers still wrap safely.
                if let Some(space) = line.rfind(' ') {
                    let tail = line[space + 1..].to_owned();
                    output.push(line[..space].to_owned());
                    line = tail;
                    width = line.chars().map(|c| {
                        let g = face.glyph_index(c).unwrap();
                        f32::from(face.glyph_hor_advance(g).unwrap_or(0)) / f32::from(face.units_per_em()) * size * 0.3528
                    }).sum();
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

pub fn generate_invoice_pdf(data: &InvoicePdfData) -> Result<Vec<u8>, AppError> {
    let mut out = Writer::new(format!("{} | Invoice {}", data.brand_name, data.invoice_number))?;
    out.line(&format!("{} | {}", data.owner_name, data.owner_email), 10.0, false)?;
    if let Some(address) = &data.business_address { out.line(address, 9.5, false)?; }
    if let (Some(label), Some(id)) = (&data.tax_label, &data.tax_id) { out.line(&format!("{label}: {id}"), 9.5, false)?; }
    out.line(&format!("Status: {} | Issued: {} | Due: {}", data.status,
        data.issued_at.as_deref().unwrap_or("—"), data.due_at.as_deref().unwrap_or("—")), 10.0, false)?;
    out.line("Bill to", 12.0, true)?;
    out.line(&data.client_name, 10.0, true)?;
    if let Some(company) = &data.client_company { out.line(company, 10.0, false)?; }
    out.line(&data.client_email, 10.0, false)?;
    if let Some(address) = &data.client_address { out.line(address, 9.5, false)?; }
    out.line("Invoice items", 12.0, true)?;
    for (index, item) in data.items.iter().enumerate() {
        out.line(&format!("{}. {}", index + 1, item.description), 10.0, true)?;
        let total = i64::from(item.quantity).checked_mul(item.unit_price_cents)
            .ok_or_else(|| AppError::BadRequest("invoice amount overflow".into()))?;
        out.line(&format!("Qty: {} | Unit: {} | Amount: {}", item.quantity,
            format_cents(item.unit_price_cents, &data.currency), format_cents(total, &data.currency)), 9.5, false)?;
    }
    out.line(&format!("Subtotal: {}", format_cents(data.subtotal_cents, &data.currency)), 11.0, false)?;
    out.line(&format!("{} ({:.2}%): {}", data.tax_label.as_deref().unwrap_or("Tax"),
        f64::from(data.tax_bps) / 100.0, format_cents(data.total_cents - data.subtotal_cents, &data.currency)), 11.0, false)?;
    out.line(&format!("Total: {}", format_cents(data.total_cents, &data.currency)), 13.0, true)?;
    if let Some(terms) = &data.terms_markdown {
        out.line("Terms & Conditions", 12.0, true)?;
        out.line(terms, 9.5, false)?;
    }
    out.finish()
}

pub fn generate_document_pdf(data: &DocumentPdfData) -> Result<Vec<u8>, AppError> {
    let mut out = Writer::new(format!("{} | {} | {}", data.brand_name, data.doc_type, data.version))?;
    out.line(&data.title, 18.0, true)?;
    out.line(&format!("Client: {} | Project: {} ({})", data.client_name, data.project_title, data.project_code), 10.0, false)?;
    for line in data.content_markdown.lines() {
        let heading = line.starts_with('#');
        out.line(line.trim_start_matches('#').trim(), if heading { 12.0 } else { 10.0 }, heading)?;
    }
    out.finish()
}

`;
s = s.slice(0,start) + replacement + s.slice(end);
fs.writeFileSync(path,s);
