use crate::domain::{DocumentStatus, InvoiceStatus, ProjectStage};
use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum WorkflowError {
    #[error("invalid transition from {from} to {to}")]
    InvalidTransition { from: String, to: String },
}

/// Validates project pipeline stage transitions.
/// Kanban allows moving forward, stepping back one stage for rework, or moving to Maintenance once Delivered.
pub fn validate_project_stage_transition(
    from: ProjectStage,
    to: ProjectStage,
) -> Result<(), WorkflowError> {
    if from == to {
        return Ok(());
    }

    let rank = |s: ProjectStage| -> u8 {
        match s {
            ProjectStage::Lead => 0,
            ProjectStage::Proposal => 1,
            ProjectStage::Active => 2,
            ProjectStage::Review => 3,
            ProjectStage::Delivered => 4,
            ProjectStage::Maintenance => 5,
        }
    };

    let f = rank(from);
    let t = rank(to);

    // Allow any forward move, or stepping back up to 1 stage (except leaving Maintenance back to Lead/Proposal).
    let allowed = if t > f {
        true
    } else {
        f - t == 1 && from != ProjectStage::Maintenance
    };

    if allowed {
        Ok(())
    } else {
        Err(WorkflowError::InvalidTransition {
            from: from.to_string(),
            to: to.to_string(),
        })
    }
}

/// Validates invoice status transitions.
pub fn validate_invoice_status_transition(
    from: InvoiceStatus,
    to: InvoiceStatus,
) -> Result<(), WorkflowError> {
    if from == to {
        return Ok(());
    }

    let allowed = matches!(
        (from, to),
        (
            InvoiceStatus::Draft,
            InvoiceStatus::Sent
                | InvoiceStatus::Paid
                | InvoiceStatus::Overdue
                | InvoiceStatus::Void
        ) | (
            InvoiceStatus::Sent,
            InvoiceStatus::Draft
                | InvoiceStatus::Paid
                | InvoiceStatus::Overdue
                | InvoiceStatus::Void
        ) | (
            InvoiceStatus::Overdue,
            InvoiceStatus::Paid | InvoiceStatus::Void
        )
    );

    if allowed {
        Ok(())
    } else {
        Err(WorkflowError::InvalidTransition {
            from: from.to_string(),
            to: to.to_string(),
        })
    }
}

/// Validates project document lifecycle transitions.
pub fn validate_document_status_transition(
    from: DocumentStatus,
    to: DocumentStatus,
) -> Result<(), WorkflowError> {
    if from == to {
        return Ok(());
    }

    let allowed = matches!(
        (from, to),
        (
            DocumentStatus::Draft,
            DocumentStatus::Sent | DocumentStatus::Archived
        ) | (
            DocumentStatus::Sent,
            DocumentStatus::Signed | DocumentStatus::Draft | DocumentStatus::Archived
        ) | (DocumentStatus::Signed, DocumentStatus::Archived)
    );

    if allowed {
        Ok(())
    } else {
        Err(WorkflowError::InvalidTransition {
            from: from.to_string(),
            to: to.to_string(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_stage_transitions() {
        assert!(
            validate_project_stage_transition(ProjectStage::Lead, ProjectStage::Proposal).is_ok()
        );
        assert!(
            validate_project_stage_transition(ProjectStage::Lead, ProjectStage::Active).is_ok()
        );
        assert!(
            validate_project_stage_transition(ProjectStage::Review, ProjectStage::Active).is_ok()
        );
        assert!(
            validate_project_stage_transition(ProjectStage::Delivered, ProjectStage::Lead).is_err()
        );
        assert!(validate_project_stage_transition(
            ProjectStage::Maintenance,
            ProjectStage::Delivered
        )
        .is_err());
    }

    #[test]
    fn invoice_status_transitions() {
        assert!(
            validate_invoice_status_transition(InvoiceStatus::Draft, InvoiceStatus::Sent).is_ok()
        );
        assert!(
            validate_invoice_status_transition(InvoiceStatus::Sent, InvoiceStatus::Paid).is_ok()
        );
        assert!(
            validate_invoice_status_transition(InvoiceStatus::Paid, InvoiceStatus::Void).is_err()
        );
        assert!(
            validate_invoice_status_transition(InvoiceStatus::Void, InvoiceStatus::Sent).is_err()
        );
    }

    #[test]
    fn document_status_transitions() {
        assert!(
            validate_document_status_transition(DocumentStatus::Draft, DocumentStatus::Sent)
                .is_ok()
        );
        assert!(
            validate_document_status_transition(DocumentStatus::Sent, DocumentStatus::Signed)
                .is_ok()
        );
        assert!(
            validate_document_status_transition(DocumentStatus::Signed, DocumentStatus::Draft)
                .is_err()
        );
    }
}
