use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("invalid enum value '{0}'")]
pub struct ParseEnumError(pub String);

macro_rules! impl_str_enum {
    ($name:ident { $($variant:ident => $str:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
        #[serde(rename_all = "SCREAMING_SNAKE_CASE")]
        pub enum $name {
            $($variant),+
        }

        impl $name {
            pub const fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $str),+
                }
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                f.write_str(self.as_str())
            }
        }

        impl FromStr for $name {
            type Err = ParseEnumError;

            fn from_str(s: &str) -> Result<Self, Self::Err> {
                match s {
                    $($str => Ok(Self::$variant),)+
                    _ => Err(ParseEnumError(s.to_owned())),
                }
            }
        }
    };
}

impl_str_enum!(UserRole {
    Admin => "ADMIN",
    Client => "CLIENT",
});

impl_str_enum!(ClientStatus {
    Lead => "LEAD",
    Active => "ACTIVE",
    Paused => "PAUSED",
    Archived => "ARCHIVED",
});

impl_str_enum!(ProjectCategory {
    Website => "WEBSITE",
    Webapp => "WEBAPP",
    Database => "DATABASE",
    Backend => "BACKEND",
    Auth => "AUTH",
    Software => "SOFTWARE",
    Mobile => "MOBILE",
    Fullstack => "FULLSTACK",
});

impl_str_enum!(ProjectStage {
    Lead => "LEAD",
    Proposal => "PROPOSAL",
    Active => "ACTIVE",
    Review => "REVIEW",
    Delivered => "DELIVERED",
    Maintenance => "MAINTENANCE",
});

impl_str_enum!(MilestoneStatus {
    Pending => "PENDING",
    InProgress => "IN_PROGRESS",
    Completed => "COMPLETED",
});

impl_str_enum!(TaskStatus {
    Todo => "TODO",
    Doing => "DOING",
    Done => "DONE",
});

impl_str_enum!(TaskPriority {
    Low => "LOW",
    Medium => "MEDIUM",
    High => "HIGH",
});

impl_str_enum!(InvoiceStatus {
    Draft => "DRAFT",
    Sent => "SENT",
    Paid => "PAID",
    Overdue => "OVERDUE",
    Void => "VOID",
});

impl_str_enum!(PaymentMethod {
    Bank => "BANK",
    Card => "CARD",
    Upi => "UPI",
    Paypal => "PAYPAL",
    Crypto => "CRYPTO",
    Other => "OTHER",
});

impl_str_enum!(DeploymentEnv {
    Dev => "DEV",
    Staging => "STAGING",
    Prod => "PROD",
});

impl_str_enum!(DeploymentStatus {
    Active => "ACTIVE",
    Maintenance => "MAINTENANCE",
    Down => "DOWN",
    Archived => "ARCHIVED",
});

impl_str_enum!(DocumentType {
    Requirements => "REQUIREMENTS",
    Proposal => "PROPOSAL",
    ContractSow => "CONTRACT_SOW",
    Nda => "NDA",
    Onboarding => "ONBOARDING",
    Handover => "HANDOVER",
    Custom => "CUSTOM",
});

impl_str_enum!(DocumentStatus {
    Draft => "DRAFT",
    Sent => "SENT",
    Signed => "SIGNED",
    Archived => "ARCHIVED",
});
