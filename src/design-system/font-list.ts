/** Curated Google Fonts available for mockup typography. */
export interface GoogleFontOption {
  id: string
  /** CSS font-family name */
  family: string
  /** Google Fonts API family param (spaces as +) */
  googleFamily: string
  weights?: string
}

export const GOOGLE_FONTS: GoogleFontOption[] = [
  {
    id: 'roboto',
    family: 'Roboto',
    googleFamily: 'Roboto',
    weights: '400;500;700',
  },
  {
    id: 'inter',
    family: 'Inter',
    googleFamily: 'Inter',
    weights: '400;500;600;700',
  },
  {
    id: 'open-sans',
    family: 'Open Sans',
    googleFamily: 'Open+Sans',
    weights: '400;600;700',
  },
  {
    id: 'lato',
    family: 'Lato',
    googleFamily: 'Lato',
    weights: '400;700',
  },
  {
    id: 'montserrat',
    family: 'Montserrat',
    googleFamily: 'Montserrat',
    weights: '400;500;600;700',
  },
  {
    id: 'poppins',
    family: 'Poppins',
    googleFamily: 'Poppins',
    weights: '400;500;600;700',
  },
  {
    id: 'nunito',
    family: 'Nunito',
    googleFamily: 'Nunito',
    weights: '400;600;700',
  },
  {
    id: 'source-sans-3',
    family: 'Source Sans 3',
    googleFamily: 'Source+Sans+3',
    weights: '400;600;700',
  },
  {
    id: 'dm-sans',
    family: 'DM Sans',
    googleFamily: 'DM+Sans',
    weights: '400;500;700',
  },
  {
    id: 'plus-jakarta-sans',
    family: 'Plus Jakarta Sans',
    googleFamily: 'Plus+Jakarta+Sans',
    weights: '400;500;600;700',
  },
  {
    id: 'manrope',
    family: 'Manrope',
    googleFamily: 'Manrope',
    weights: '400;500;600;700',
  },
  {
    id: 'work-sans',
    family: 'Work Sans',
    googleFamily: 'Work+Sans',
    weights: '400;500;600;700',
  },
]
