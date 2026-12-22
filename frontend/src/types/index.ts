export type UserRole = "SUPERADMIN" | "TENANT_ADMIN" | "EMPLOYER" | "SUPERVISOR" | "WORKER";

export interface User {
  id: string;
  tenant_id: string | null;
  worker_id: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  document: string | null;
  plan: string;
  is_active: boolean;
  settings: Record<string, unknown>;
  created_at: string;
}

export interface WorkSite {
  id: string;
  tenant_id: string;
  supervisor_user_id: string | null;
  name: string;
  address: string;
  neighborhood: string | null;
  city: string;
  reference_point: string | null;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
  require_selfie: boolean | null;
  is_active: boolean;
  created_at: string;
}

export interface Worker {
  id: string;
  full_name: string;
  nickname: string | null;
  phone: string;
  specialties: string[];
  experience_years: number;
  has_own_tools: boolean;
  city: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  max_distance_km: number;
  expected_daily_rate: number;
  pix_key: string | null;
  photo_url: string | null;
  availability_days: string[];
  is_active: boolean;
  is_available: boolean;
  is_marketplace_visible: boolean;
  origin_tenant_id: string | null;
  rating_avg: number;
  rating_count: number;
  punctuality_score: number;
  tenant_status: string | null;
  is_exclusive_private: boolean | null;
  created_at: string;
}

export interface JobOrder {
  id: string;
  tenant_id: string;
  work_site_id: string;
  work_site_name: string | null;
  title: string;
  description: string;
  specialty: string;
  vacancies_total: number;
  vacancies_filled: number;
  start_date: string;
  end_date: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  pay_model: string;
  pay_rate: number;
  provides_lunch: boolean;
  provides_transport: boolean;
  include_marketplace: boolean;
  max_distance_km: number;
  status: string;
  current_wave: number;
  created_at: string;
}

export interface JobOffer {
  id: string;
  job_order_id: string;
  worker_id: string;
  worker_name: string | null;
  worker_phone: string | null;
  job_title: string | null;
  work_site_name: string | null;
  pay_rate: number | null;
  start_date: string | null;
  wave_number: number;
  match_score: number;
  status: string;
  sent_at: string;
  responded_at: string | null;
}

export interface JobAssignment {
  id: string;
  tenant_id: string;
  job_order_id: string;
  work_site_id: string;
  worker_id: string;
  worker_name: string | null;
  worker_phone: string | null;
  work_site_name: string | null;
  work_site_address: string | null;
  work_site_latitude: number | null;
  work_site_longitude: number | null;
  geofence_radius_meters: number | null;
  job_title: string | null;
  specialty: string | null;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  agreed_rate: number;
  pay_model: string;
  status: string;
  day_before_confirmed_at: string | null;
  created_at: string;
}

export interface TimeEntry {
  id: string;
  tenant_id: string;
  assignment_id: string;
  worker_id: string;
  worker_name: string | null;
  work_site_id: string;
  work_site_name: string | null;
  work_date: string;
  entry_type: "CHECK_IN" | "BREAK_START" | "BREAK_END" | "CHECK_OUT";
  recorded_at: string;
  source: string;
  latitude: number | null;
  longitude: number | null;
  distance_meters: number | null;
  photo_url: string | null;
  validation_status: "VALIDATED" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  validation_reason: string | null;
  review_notes: string | null;
}

export interface WorkdaySummary {
  id: string;
  tenant_id: string;
  assignment_id: string;
  worker_id: string;
  worker_name: string | null;
  worker_pix: string | null;
  work_site_id: string;
  work_site_name: string | null;
  work_date: string;
  check_in_at: string | null;
  break_start_at: string | null;
  break_end_at: string | null;
  check_out_at: string | null;
  worked_minutes: number;
  break_minutes: number;
  late_minutes: number;
  overtime_minutes: number;
  base_amount: number;
  overtime_amount: number;
  bonus_amount: number;
  deduction_amount: number;
  total_amount: number;
  payment_status: "OPEN" | "APPROVED" | "PAID";
  paid_at: string | null;
  notes: string | null;
}

export interface ChatMessage {
  id: string;
  tenant_id: string | null;
  assignment_id: string | null;
  worker_id: string | null;
  sender_role: string;
  channel: string;
  direction: string;
  message_type: string;
  content: string;
  media_url: string | null;
  created_at: string;
}

export interface WhatsAppInstance {
  id: string;
  tenant_id: string | null;
  name: string;
  provider: string;
  base_url: string | null;
  instance_key: string;
  phone_number: string | null;
  status: string;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
}

export interface Review {
  id: string;
  assignment_id: string;
  worker_id: string;
  worker_name?: string | null;
  job_title?: string | null;
  work_site_name?: string | null;
  reviewer_role: string;
  reviewer_name?: string | null;
  rating: number;
  behavior_rating?: number;
  punctuality_rating: number;
  tags?: string[];
  comment: string | null;
  created_at: string;
}
