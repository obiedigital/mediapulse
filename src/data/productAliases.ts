/**
 * Analyst clean-up of product names as typed in the reports (spelling, case,
 * spacing). Keys are compared after lower-casing and collapsing whitespace.
 * Names not listed are kept as typed (trimmed).
 */
const ALIASES: Record<string, string> = {
  // Orange
  'maxit app': 'MaxIt', 'max it app': 'MaxIt', 'maxit': 'MaxIt',
  'orange 5 g': 'Orange 5G',
  'om-limit increase': 'OM Limit Increase', 'om- limit increase': 'OM Limit Increase',
  'om & access bank': 'OM & Access Bank', 'om- access bank': 'OM & Access Bank',
  'om + absa': 'OM & ABSA', 'om+ absa': 'OM & ABSA',
  'absa mobitap': 'ABSA MobiTap',
  'iphone 13': 'iPhone 13', 'iphone13': 'iPhone 13',
  'fa cup': 'FA Cup', 'fa cup fixtures': 'FA Cup',
  'top’a o pop’e': 'Top’a O Pop’e', "top'a o pop'e": 'Top’a O Pop’e',
  'n’stakolle': 'N’stakolle', "n'stakolle": 'N’stakolle',
  'om- re keteka 15': 'OM Re Keteka 15',
  // Mascom
  'sip trucking': 'SIP Trunking', 'sip trunking': 'SIP Trunking',
  'softphone': 'Mascom Softphone', 'mascom softphone': 'Mascom Softphone', 'mascom sofphone': 'Mascom Softphone',
  'masika le ditsala': 'Masika le Ditsala', 'masika di tsala': 'Masika le Ditsala',
  'batanani': 'Batanani Walk', 'batanani walks': 'Batanani Walk', 'batanani walk': 'Batanani Walk',
  'my surf': 'MySurf', 'mysurf': 'MySurf',
  'mysuft lte': 'MySurf LTE', 'mysurf lte speed': 'MySurf LTE',
  'mysuft turbo 5g': 'MySurf Turbo 5G', 'mysurf turbo': 'MySurf Turbo 5G', 'mysurfturbo': 'MySurf Turbo 5G',
  'myhomefibre': 'MyHome Fibre', 'myhome fibre': 'MyHome Fibre',
  'mysatellite': 'MySatellite',
  'made4me': 'Made4Me', 'made4me bundles': 'Made4Me',
  'myflexi plan': 'MyFlexiPlan',
  'myevent wifi': 'MyEvent Wi-Fi', 'myevent wi-fi': 'MyEvent Wi-Fi',
  'wi-fi': 'Wi-Fi',
  'samsung s25 ultra': 'Samsung Galaxy S25 Ultra',
  'samsung galaxy s25': 'Samsung Galaxy S25',
  'mascom live sessions': 'Mascom Live Session',
  're mo teng- afcon': 'Re Mo Teng (AFCON)',
  'myzaka bulk payment': 'MyZaka Bulk Payments',
  // BTC
  'own your mark': 'Own Your Mark', 'own your mark l': 'Own Your Mark',
  'turnup bundle': 'TurnUp Bundle', 'turn up bundles': 'TurnUp Bundle',
  'remmogo': 'Re Mmogo', 're mmogo': 'Re Mmogo',
  'unlimited interenet': 'Unlimited Internet',
  'run your home': 'Run Your Home',
  'befree bundles': 'BeFree', 'befree': 'BeFree',
  'esim': 'BTC eSIM', 'btc esim': 'BTC eSIM',
  'btc- trolley dash': 'BTC Trolley Dash',
};

export function cleanProduct(raw: string): string {
  const t = raw.trim().replace(/\s+/g, ' ');
  return ALIASES[t.toLowerCase()] ?? t;
}
