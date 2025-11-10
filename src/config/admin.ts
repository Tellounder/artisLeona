const fallbackEmails = ["pollostellos.arg@gmail.com", "casamariana32@gmail.com"];

const envEmails =
  import.meta.env.VITE_ADMIN_EMAILS ??
  import.meta.env.VITE_ADMIN_EMAIL ??
  fallbackEmails.join(",");

const parsed = envEmails
  .split(",")
  .map((value: string) => value.trim().toLowerCase())
  .filter((value: string) => value.length > 0);

export const ADMIN_EMAILS = parsed.length ? parsed : fallbackEmails;

export const PRIMARY_ADMIN_EMAIL = ADMIN_EMAILS[0];

export const isAdminEmail = (email: string | null | undefined): boolean => {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
};
