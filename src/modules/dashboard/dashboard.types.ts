export interface RevenueStats {
  real: number;
  potential: number;
  conversionRate: number;
}

export interface OrderStats {
  total: number;
  pending: number;
  delivered: number;
  cancelled: number;
}

export interface TopProduct {
  productId: string;
  productName: string;
  category: string | null;
  photo: string | null;
  totalQuantity: number;
  totalRevenue: number;
}

export interface CriticalStock {
  productId: string;
  productName: string;
  stockAvailable: number;
  alertThreshold: number;
}

export interface TopCustomer {
  customerId: string;
  name: string | null;
  whatsapp: string | null;
  totalSpent: number;
  ordersCount: number;
}

export interface SeriesPoint {
  label: string;
  delivered: number;
  pending: number;
  cancelled: number;
  revenue: number;
}

/** revenue / orders / customers : variation en % (null si rien à comparer). conversion : écart en points. */
export interface DashboardTrends {
  revenue: number | null;
  orders: number | null;
  customers: number | null;
  conversion: number;
}

export interface DashboardResponse {
  period: "today" | "week" | "month";
  revenue: RevenueStats;
  orders: OrderStats;
  topProducts: TopProduct[];
  criticalStock: CriticalStock[];
  activeCustomers: number;
  topCustomers: TopCustomer[];
  series: SeriesPoint[];
  trends: DashboardTrends;
}
