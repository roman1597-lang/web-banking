// How a passcode reaches the user (D3, D67). Tests inject a fake that
// records each code; dev sends through Nodemailer's Ethereal (mailer-ethereal.ts).
export interface Mailer {
  sendPasscode(to: string, code: string): Promise<void>;
}
