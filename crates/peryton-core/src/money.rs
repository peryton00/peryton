use crate::domain::InvoiceStatus;
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineItemInput {
    pub quantity: i32,
    pub unit_price_cents: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct InvoiceTotals {
    pub subtotal_cents: i64,
    pub tax_cents: i64,
    pub total_cents: i64,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum MoneyError {
    #[error("line item quantity must be > 0")]
    InvalidQuantity,
    #[error("unit price cents must be >= 0")]
    InvalidUnitPrice,
    #[error("discount_cents must be between 0 and subtotal_cents")]
    InvalidDiscount,
    #[error("tax_bps must be between 0 and 100000")]
    InvalidTaxBps,
    #[error("monetary calculation overflow")]
    Overflow,
}

/// Computes subtotal, tax (half-up rounding from basis points), and total in integer cents.
pub fn calculate_invoice_totals(
    items: &[LineItemInput],
    tax_bps: i32,
) -> Result<InvoiceTotals, MoneyError> {
    calculate_invoice_totals_with_discount(items, 0, tax_bps)
}

/// Computes subtotal, applies discount before tax, then adds tax in integer cents.
pub fn calculate_invoice_totals_with_discount(
    items: &[LineItemInput],
    discount_cents: i64,
    tax_bps: i32,
) -> Result<InvoiceTotals, MoneyError> {
    if !(0..=100_000).contains(&tax_bps) {
        return Err(MoneyError::InvalidTaxBps);
    }
    if discount_cents < 0 {
        return Err(MoneyError::InvalidDiscount);
    }

    let mut subtotal: i128 = 0;
    for item in items {
        if item.quantity <= 0 {
            return Err(MoneyError::InvalidQuantity);
        }
        if item.unit_price_cents < 0 {
            return Err(MoneyError::InvalidUnitPrice);
        }
        let line = i128::from(item.quantity) * i128::from(item.unit_price_cents);
        subtotal = subtotal.checked_add(line).ok_or(MoneyError::Overflow)?;
    }

    let discount = i128::from(discount_cents);
    if discount > subtotal {
        return Err(MoneyError::InvalidDiscount);
    }
    let taxable = subtotal - discount;
    let tax = (taxable * i128::from(tax_bps) + 5_000) / 10_000;
    let total = taxable.checked_add(tax).ok_or(MoneyError::Overflow)?;

    Ok(InvoiceTotals {
        subtotal_cents: i64::try_from(subtotal).map_err(|_| MoneyError::Overflow)?,
        tax_cents: i64::try_from(tax).map_err(|_| MoneyError::Overflow)?,
        total_cents: i64::try_from(total).map_err(|_| MoneyError::Overflow)?,
    })
}

/// Determines the updated invoice status after recording a payment.
pub fn invoice_status_after_payment(
    current: InvoiceStatus,
    total_cents: i64,
    total_paid_cents: i64,
) -> InvoiceStatus {
    if current == InvoiceStatus::Void {
        return InvoiceStatus::Void;
    }
    if total_paid_cents >= total_cents {
        InvoiceStatus::Paid
    } else if current == InvoiceStatus::Draft {
        InvoiceStatus::Sent
    } else {
        current
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calculates_gst_and_rounding() {
        let items = [
            LineItemInput {
                quantity: 2,
                unit_price_cents: 15_000,
            },
            LineItemInput {
                quantity: 1,
                unit_price_cents: 555,
            },
        ];
        // Subtotal = 30555; 18% (1800 bps) = 5499.9 -> 5500; Total = 36055
        let totals = calculate_invoice_totals(&items, 1800).unwrap();
        assert_eq!(totals.subtotal_cents, 30_555);
        assert_eq!(totals.tax_cents, 5_500);
        assert_eq!(totals.total_cents, 36_055);
    }

    #[test]
    fn rejects_invalid_inputs() {
        let bad_qty = [LineItemInput {
            quantity: 0,
            unit_price_cents: 100,
        }];
        assert_eq!(
            calculate_invoice_totals(&bad_qty, 0),
            Err(MoneyError::InvalidQuantity)
        );

        let bad_price = [LineItemInput {
            quantity: 1,
            unit_price_cents: -1,
        }];
        assert_eq!(
            calculate_invoice_totals(&bad_price, 0),
            Err(MoneyError::InvalidUnitPrice)
        );
        assert_eq!(
            calculate_invoice_totals(&[], -10),
            Err(MoneyError::InvalidTaxBps)
        );
    }

    #[test]
    fn payment_status_progression() {
        assert_eq!(
            invoice_status_after_payment(InvoiceStatus::Sent, 10_000, 5_000),
            InvoiceStatus::Sent
        );
        assert_eq!(
            invoice_status_after_payment(InvoiceStatus::Sent, 10_000, 10_000),
            InvoiceStatus::Paid
        );
        assert_eq!(
            invoice_status_after_payment(InvoiceStatus::Overdue, 10_000, 10_000),
            InvoiceStatus::Paid
        );
    }

    #[test]
    fn calculates_discount_before_tax() {
        let items = [LineItemInput {
            quantity: 1,
            unit_price_cents: 100_000,
        }];
        // 1000.00 - 200.00 discount = 800.00 taxable + 10% tax (80.00) = 880.00
        let totals = calculate_invoice_totals_with_discount(&items, 20_000, 1000).unwrap();
        assert_eq!(totals.subtotal_cents, 100_000);
        assert_eq!(totals.tax_cents, 8_000);
        assert_eq!(totals.total_cents, 88_000);
        assert_eq!(
            calculate_invoice_totals_with_discount(&items, 120_000, 0),
            Err(MoneyError::InvalidDiscount)
        );
    }
}
