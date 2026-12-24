import type React from 'react';
import {
  Atom,
  Backpack,
  Bank,
  BookOpenText,
  Books,
  Brain,
  Briefcase,
  Browsers,
  Buildings,
  Calculator,
  Camera,
  Certificate,
  ChalkboardTeacher,
  ChartBar,
  ChartLineUp,
  Clock,
  Cloud,
  Code,
  Coins,
  Compass,
  Cpu,
  CreditCard,
  Crown,
  CurrencyCircleDollar,
  Database,
  Desktop,
  DeviceMobile,
  Dna,
  Feather,
  FileText,
  FilmSlate,
  FilmStrip,
  FirstAidKit,
  Flask,
  Function as MathFunction,
  GearSix,
  Globe,
  GlobeHemisphereWest,
  GraduationCap,
  Graph,
  HandWaving,
  Handshake,
  Heart,
  Heartbeat,
  IdentificationCard,
  Key,
  Layout,
  Lightbulb,
  Lightning,
  Link,
  MagicWand,
  MagnifyingGlass,
  Medal,
  Megaphone,
  Microphone,
  MicrophoneStage,
  Newspaper,
  NumberCircleFive,
  NumberCircleFour,
  NumberCircleOne,
  NumberCircleThree,
  NumberCircleTwo,
  PaintBrushBroad,
  PenNib,
  PencilSimpleLine,
  PiggyBank,
  Pill,
  PuzzlePiece,
  Repeat,
  Robot,
  RocketLaunch,
  Scales,
  Scroll,
  ShieldCheck,
  Smiley,
  Sparkle,
  Stethoscope,
  Strategy,
  Target,
  TerminalWindow,
  Tooth,
  Translate,
  TrendUp,
  Users,
  UsersThree,
  Wallet,
  WarningOctagon,
  Waveform,
  ChatCircleDots,
} from '@phosphor-icons/react';

export type IconComponent = React.ComponentType<{
  size?: number | string;
  weight?: 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone';
  className?: string;
}>;

const SUBJECT_ICON_MAP: Record<string, IconComponent> = {
  // School stages
  elementary: Backpack,
  middle: PencilSimpleLine,
  high: GraduationCap,

  // University fields
  humanities: Brain,
  'languages-literature': Translate,
  'science-tech': Atom,
  'medical-sciences': Stethoscope,
  'economics-management': ChartLineUp,
  'law-politics': Scales,
  'media-communication': Newspaper,

  // Digital & Creative
  'digital-foundations': Desktop,
  'programming-development': Code,
  'artificial-intelligence': Robot,
  'digital-creativity': PaintBrushBroad,
  cybersecurity: ShieldCheck,

  // Technology & Finance
  'finance-fundamentals': Coins,
  fintech: CurrencyCircleDollar,

  // Languages & Communication
  arabic: Feather,
  french: Translate,
  english: Globe,
  tamazight: GlobeHemisphereWest,
  spanish: ChatCircleDots,
  german: Books,
  turkish: Compass,
  chinese: Sparkle,
  russian: BookOpenText,
  'communication-skills': MicrophoneStage,

  // Personal Development
  'thinking-skills': Lightbulb,
  'self-management': Target,
  'social-skills': UsersThree,
  'career-planning': Briefcase,
  'health-safety': Heartbeat,
};

const LEVEL_ICON_MAP: Record<string, IconComponent> = {
  // Elementary grades
  'elementary-grade-1': NumberCircleOne,
  'elementary-grade-2': NumberCircleTwo,
  'elementary-grade-3': NumberCircleThree,
  'elementary-grade-4': NumberCircleFour,
  'elementary-grade-5': NumberCircleFive,

  // Middle school grades
  'middle-grade-1': NumberCircleOne,
  'middle-grade-2': NumberCircleTwo,
  'middle-grade-3': NumberCircleThree,
  'middle-grade-4': Certificate,

  // High school tracks
  'high-experimental': Flask,
  'high-math': MathFunction,
  'high-technical': GearSix,
  'high-management': ChartLineUp,
  'high-literature': Feather,
  'high-languages': Translate,

  // Humanities
  'hum-psych-clinical': Brain,
  'hum-psych-school': ChalkboardTeacher,
  'hum-psych-work': Briefcase,
  'hum-edu-systems': GraduationCap,
  'hum-edu-measurement': ChartBar,
  'hum-sociology': UsersThree,
  'hum-philosophy': Lightbulb,
  'hum-history': Scroll,
  'hum-orthophony': Waveform,
  'hum-library': Books,
  'hum-anthropology': GlobeHemisphereWest,

  // Languages & Literature
  'langlit-arabic-lit': Feather,
  'langlit-translation': Translate,
  'langlit-french': ChatCircleDots,
  'langlit-english': Globe,
  'langlit-turkish': Compass,
  'langlit-russian': GlobeHemisphereWest,

  // Science & Tech
  'science-math': MathFunction,
  'science-physics': Atom,
  'science-chemistry': Flask,
  'science-biology': Dna,
  'science-computing': Code,
  'science-civil': Buildings,
  'science-electrical': Lightning,
  'science-mechanical': GearSix,
  'science-electronics': Cpu,

  // Medical Sciences
  'med-general': Stethoscope,
  'med-pharmacy': Pill,
  'med-dentistry': Tooth,
  'med-nursing': FirstAidKit,

  // Economics & Management
  'eco-accounting': Calculator,
  'eco-marketing': Megaphone,
  'eco-business': Briefcase,
  'eco-economics': ChartLineUp,

  // Law & Politics
  'law-public': Scales,
  'law-private': FileText,
  'law-international': Globe,
  'law-political': Bank,

  // Media & Communication
  'media-journalism': Newspaper,
  'media-organizational': UsersThree,
  'media-audiovisual': FilmStrip,

  // Digital Foundations
  'digital-literacy': Desktop,
  'office-tools': FileText,
  'cloud-storage': Cloud,
  'digital-search': MagnifyingGlass,

  // Programming & Development
  'scratch-kids': PuzzlePiece,
  'prog-python': TerminalWindow,
  'prog-web': Browsers,
  'prog-mobile': DeviceMobile,
  'prog-database': Database,

  // Artificial Intelligence
  'ai-intro': Sparkle,
  'ai-ml': Brain,
  'ai-deep': Graph,
  'ai-data': ChartBar,
  'ai-robotics': Robot,

  // Digital Creativity
  'creative-graphic': PenNib,
  'creative-uiux': Layout,
  'creative-video': FilmSlate,
  'creative-animation': MagicWand,
  'creative-podcast': Microphone,
  'creative-photo': Camera,

  // Cybersecurity
  'cyber-data': ShieldCheck,
  'cyber-passwords': Key,
  'cyber-fraud': WarningOctagon,
  'cyber-ethics': Scales,

  // Finance Fundamentals
  'fin-economics': ChartLineUp,
  'fin-accounting': Calculator,
  'fin-personal': PiggyBank,
  'fin-markets': TrendUp,

  // FinTech
  'fintech-intro': Coins,
  'fintech-blockchain': Link,
  'fintech-crypto': CurrencyCircleDollar,
  'fintech-payment': CreditCard,
  'fintech-banks': Bank,
  'fintech-trading': ChartBar,

  // Communication Skills
  'comm-speaking': MicrophoneStage,
  'comm-admin': FileText,
  'comm-translation': Translate,
  'comm-digital': ChatCircleDots,
  'comm-body': HandWaving,

  // Thinking Skills
  'think-critical': Brain,
  'think-creative': Lightbulb,
  'think-problem': PuzzlePiece,
  'think-strategy': Strategy,

  // Self Management
  'self-time': Clock,
  'self-goals': Target,
  'self-stress': Heart,
  'self-habits': Repeat,
  'self-learning': BookOpenText,

  // Social Skills
  'social-eq': Smiley,
  'social-leadership': Crown,
  'social-team': UsersThree,
  'social-negotiation': Handshake,
  'social-relations': Users,

  // Career Planning
  'career-self': Compass,
  'career-cv': IdentificationCard,
  'career-interviews': Briefcase,
  'career-entrepreneur': RocketLaunch,
  'career-finance': Wallet,

  // Health & Safety
  'health-nutrition': Heartbeat,
  'health-mental': Brain,
  'health-firstaid': FirstAidKit,
  'health-road': ShieldCheck,
};

export function getSubjectIcon(subjectId: string): IconComponent {
  return Object.prototype.hasOwnProperty.call(SUBJECT_ICON_MAP, subjectId)
    ? SUBJECT_ICON_MAP[subjectId]
    : BookOpenText;
}

export function getLevelIcon(levelId: string, subjectId?: string): IconComponent {
  if (Object.prototype.hasOwnProperty.call(LEVEL_ICON_MAP, levelId)) {
    return LEVEL_ICON_MAP[levelId];
  }

  // Progressive icons for language proficiency levels
  if (levelId.endsWith('-beginner') || levelId.endsWith('-a1')) return Sparkle;
  if (levelId.endsWith('-a2')) return ChatCircleDots;
  if (levelId.endsWith('-intermediate') || levelId.endsWith('-b1')) return Translate;
  if (levelId.endsWith('-b2')) return BookOpenText;
  if (levelId.endsWith('-advanced') || levelId.endsWith('-c1')) return Medal;
  if (levelId.endsWith('-pro') || levelId.endsWith('-expert') || levelId.endsWith('-c2')) return Crown;

  return subjectId ? getSubjectIcon(subjectId) : BookOpenText;
}
