// Clay flag tiles (Higgsfield, light clay style, 2026-12-16), 96px transparent PNGs, keyed by
// ISO country code. Used instead of the emoji flag wherever a country is shown; fall back to
// `Country.flag` (emoji) for any code missing here.
import type { ImageSourcePropType } from 'react-native';

export const FLAG_IMAGES: Record<string, ImageSourcePropType> = {
  AR: require('@/assets/images/flags/ar.png'),
  AT: require('@/assets/images/flags/at.png'),
  AU: require('@/assets/images/flags/au.png'),
  BE: require('@/assets/images/flags/be.png'),
  BG: require('@/assets/images/flags/bg.png'),
  BR: require('@/assets/images/flags/br.png'),
  CA: require('@/assets/images/flags/ca.png'),
  CH: require('@/assets/images/flags/ch.png'),
  CY: require('@/assets/images/flags/cy.png'),
  DE: require('@/assets/images/flags/de.png'),
  DK: require('@/assets/images/flags/dk.png'),
  ES: require('@/assets/images/flags/es.png'),
  FI: require('@/assets/images/flags/fi.png'),
  FR: require('@/assets/images/flags/fr.png'),
  GB: require('@/assets/images/flags/gb.png'),
  GR: require('@/assets/images/flags/gr.png'),
  HR: require('@/assets/images/flags/hr.png'),
  IE: require('@/assets/images/flags/ie.png'),
  IN: require('@/assets/images/flags/in.png'),
  IT: require('@/assets/images/flags/it.png'),
  JP: require('@/assets/images/flags/jp.png'),
  MX: require('@/assets/images/flags/mx.png'),
  NL: require('@/assets/images/flags/nl.png'),
  NO: require('@/assets/images/flags/no.png'),
  PL: require('@/assets/images/flags/pl.png'),
  PT: require('@/assets/images/flags/pt.png'),
  RO: require('@/assets/images/flags/ro.png'),
  RS: require('@/assets/images/flags/rs.png'),
  SE: require('@/assets/images/flags/se.png'),
  TR: require('@/assets/images/flags/tr.png'),
  US: require('@/assets/images/flags/us.png'),
  ZA: require('@/assets/images/flags/za.png'),
};
