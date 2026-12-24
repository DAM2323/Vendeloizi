// lib/shared/messages.ts
/** Messages that travel as text, in English. The text is also the key the interface uses to translate it. */
export const MESSAGES = {
  // Form fields: schemas and server checks.
  invalid: "Check this field.",
  id: "Invalid id.",
  email: "Enter a valid email.",
  password: "Enter your password.",
  passwordWeak: "Choose a stronger password.",
  min3: "Use at least 3 characters.",
  min8: "Use at least 8 characters.",
  max30: "Use 30 characters or fewer.",
  max40: "Use 40 characters or fewer.",
  max60: "Use 60 characters or fewer.",
  max72: "Use 72 characters or fewer.",
  max80: "Use 80 characters or fewer.",
  slugFormat: "Use letters, numbers and single hyphens.",
  storeName: "Enter your store name.",
  whatsapp: "Enter a valid WhatsApp number, for example +51 987 654 321.",
  name: "Enter a name.",
  category: "Pick a category.",
  color: "Enter a color or leave it blank.",
  price: "Enter a price.",
  pricePositive: "Enter a price above 0.",
  priceDecimals: "Use up to 2 decimals.",
  wholeNumber: "Use whole numbers.",
  sizeFormat: "Use up to 12 letters or numbers.",
  sizesMin: "Add at least one size.",
  sizesMax: "Use 30 sizes or fewer.",
  sizesUnique: "Each size can appear only once.",
  sizeListed: "That size is already in the list.",
  units: "Enter a number from 1 to 999.",
  photo: "Choose a photo.",
  // Failures the server never sees.
  offline: "No connection. Check your signal and try again.",
  uploadFailed: "The photo did not upload. Try again.",
  uploadTimeout: "The upload took too long. Check your signal and try again.",
} as const;
export type MessageKey = keyof typeof MESSAGES;
