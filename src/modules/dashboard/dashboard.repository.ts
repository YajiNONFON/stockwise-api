import { prisma } from "../../infrastructure/database/prisma.cloud";

function getDateRange(period: "today" | "week" | "month"): {
  start: Date;
  end: Date;
} {
  const now = new Date();
  const start = new Date();

  if (period === "today") {
    start.setHours(0, 0, 0, 0);
  } else if (period === "week") {
    const day = start.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    start.setDate(start.getDate() + diff);
    start.setHours(0, 0, 0, 0);
  } else if (period === "month") {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
  }

  return { start, end: now };
}


type Period = "today" | "week" | "month";

/** Même moment de la période précédente (hier / semaine dernière / mois dernier). */
function getPreviousRange(
  period: Period,
  start: Date,
  end: Date,
): { start: Date; end: Date } {
  const shiftMonthBack = (d: Date): Date => {
    const target = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const lastDay = new Date(
      target.getFullYear(),
      target.getMonth() + 1,
      0,
    ).getDate();
    target.setDate(Math.min(d.getDate(), lastDay));
    target.setHours(
      d.getHours(),
      d.getMinutes(),
      d.getSeconds(),
      d.getMilliseconds(),
    );
    return target;
  };

  if (period === "month") {
    return { start: shiftMonthBack(start), end: shiftMonthBack(end) };
  }

  const days = period === "today" ? 1 : 7;
  const prevStart = new Date(start);
  const prevEnd = new Date(end);
  prevStart.setDate(prevStart.getDate() - days);
  prevEnd.setDate(prevEnd.getDate() - days);
  return { start: prevStart, end: prevEnd };
}

/** Variation en % (1 décimale). null si la période précédente est vide. */
function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

const WEEK_LABELS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export const dashboardRepository = {
  async getRevenueStats(userId: string, start: Date, end: Date) {
    const orders = await prisma.order.groupBy({
      by: ["status"],
      where: {
        userId,
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
      _sum: { total: true },
      _count: { id: true },
    });

    const delivered = orders.find((o) => o.status === "DELIVERED");
    const pending = orders.find((o) => o.status === "PENDING");
    const cancelled = orders.find((o) => o.status === "CANCELLED");

    const deliveredCount = delivered?._count.id ?? 0;
    const cancelledCount = cancelled?._count.id ?? 0;
    const total = deliveredCount + cancelledCount;

    return {
      real: Number(delivered?._sum.total ?? 0),
      potential: Number(pending?._sum.total ?? 0),
      conversionRate:
        total > 0 ? Math.round((deliveredCount / total) * 100) : 0,
    };
  },

  async getOrderStats(userId: string, start: Date, end: Date) {
    const orders = await prisma.order.groupBy({
      by: ["status"],
      where: {
        userId,
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
      _count: { id: true },
    });

    const find = (status: string) =>
      orders.find((o) => o.status === status)?._count.id ?? 0;

    return {
      total: orders.reduce((sum, o) => sum + o._count.id, 0),
      pending: find("PENDING"),
      delivered: find("DELIVERED"),
      cancelled: find("CANCELLED"),
    };
  },

  async getTopProducts(userId: string, start: Date, end: Date) {
    const items = await prisma.orderItem.groupBy({
      by: ["productId"],
      where: {
        order: {
          userId,
          status: "DELIVERED",
          createdAt: { gte: start, lte: end },
          deletedAt: null,
        },
      },
      _sum: { quantity: true, subtotal: true },
      orderBy: { _sum: { subtotal: "desc" } },
      take: 5,
    });

    const productIds = items.map((i) => i.productId);
    const found = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, category: true, photo: true },
    });
    const byId = new Map(found.map((p) => [p.id, p]));

    const products = items.map((item) => {
      const product = byId.get(item.productId);
      return {
        productId: item.productId,
        productName: product?.name ?? "Unknown",
        category: product?.category ?? null,
        photo: product?.photo ?? null,
        totalQuantity: item._sum.quantity ?? 0,
        totalRevenue: Number(item._sum.subtotal ?? 0),
      };
    });

    return products;
  },

  async getCriticalStock(userId: string) {
    const products = await prisma.product.findMany({
      where: {
        userId,
        deletedAt: null,
        alertThreshold: { not: null },
      },
      select: {
        id: true,
        name: true,
        stockTotal: true,
        stockReserved: true,
        alertThreshold: true,
      },
    });

    return products
      .filter((p) => p.stockTotal - p.stockReserved < p.alertThreshold!)
      .map((p) => ({
        productId: p.id,
        productName: p.name,
        stockAvailable: p.stockTotal - p.stockReserved,
        alertThreshold: p.alertThreshold!,
      }));
  },

  async getActiveCustomers(userId: string, start: Date, end: Date) {
    const customers = await prisma.order.groupBy({
      by: ["customerId"],
      where: {
        userId,
        status: "DELIVERED",
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
    });

    return customers.length;
  },

  async getTopCustomers(userId: string, start: Date, end: Date) {
    const grouped = await prisma.order.groupBy({
      by: ["customerId"],
      where: {
        userId,
        status: "DELIVERED",
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
      _sum: { total: true },
      _count: { id: true },
      orderBy: { _sum: { total: "desc" } },
      take: 4,
    });

    const customers = await prisma.customer.findMany({
      where: { id: { in: grouped.map((g) => g.customerId) } },
      select: { id: true, name: true, whatsapp: true },
    });
    const byId = new Map(customers.map((c) => [c.id, c]));

    return grouped.map((g) => ({
      customerId: g.customerId,
      name: byId.get(g.customerId)?.name ?? null,
      whatsapp: byId.get(g.customerId)?.whatsapp ?? null,
      totalSpent: Number(g._sum.total ?? 0),
      ordersCount: g._count.id,
    }));
  },

  /** Commandes de la période, regroupées pour le graphique (par statut). */
  async getSeries(userId: string, period: Period, start: Date, end: Date) {
    const orders = await prisma.order.findMany({
      where: {
        userId,
        createdAt: { gte: start, lte: end },
        deletedAt: null,
      },
      select: { createdAt: true, status: true, total: true },
    });

    let buckets: { label: string }[];
    let indexOf: (d: Date) => number;

    if (period === "today") {
      // 12 tranches de 2 heures
      buckets = Array.from({ length: 12 }, (_, i) => ({
        label: `${String(i * 2).padStart(2, "0")}h`,
      }));
      indexOf = (d) => Math.floor(d.getHours() / 2);
    } else if (period === "week") {
      buckets = WEEK_LABELS.map((label) => ({ label }));
      indexOf = (d) => (d.getDay() + 6) % 7;
    } else {
      const daysInMonth = new Date(
        start.getFullYear(),
        start.getMonth() + 1,
        0,
      ).getDate();
      buckets = Array.from({ length: daysInMonth }, (_, i) => ({
        label: String(i + 1),
      }));
      indexOf = (d) => d.getDate() - 1;
    }

    const series = buckets.map((b) => ({
      label: b.label,
      delivered: 0,
      pending: 0,
      cancelled: 0,
      revenue: 0,
    }));

    for (const o of orders) {
      const point = series[indexOf(o.createdAt)];
      if (!point) continue;
      if (o.status === "DELIVERED") {
        point.delivered += 1;
        point.revenue += Number(o.total);
      } else if (o.status === "PENDING") {
        point.pending += 1;
      } else if (o.status === "CANCELLED") {
        point.cancelled += 1;
      }
    }

    return series;
  },

  async getDashboard(userId: string, period: Period) {
    const { start, end } = getDateRange(period);
    const prev = getPreviousRange(period, start, end);

    const [
      revenue,
      orders,
      topProducts,
      criticalStock,
      activeCustomers,
      topCustomers,
      series,
      prevRevenue,
      prevOrders,
      prevActiveCustomers,
    ] = await Promise.all([
      this.getRevenueStats(userId, start, end),
      this.getOrderStats(userId, start, end),
      this.getTopProducts(userId, start, end),
      this.getCriticalStock(userId),
      this.getActiveCustomers(userId, start, end),
      this.getTopCustomers(userId, start, end),
      this.getSeries(userId, period, start, end),
      this.getRevenueStats(userId, prev.start, prev.end),
      this.getOrderStats(userId, prev.start, prev.end),
      this.getActiveCustomers(userId, prev.start, prev.end),
    ]);

    // Variation vs même moment de la période précédente.
    // revenue / orders / customers : en % (null si rien à comparer).
    // conversion : écart en points.
    const trends = {
      revenue: pctChange(revenue.real, prevRevenue.real),
      orders: pctChange(orders.total, prevOrders.total),
      customers: pctChange(activeCustomers, prevActiveCustomers),
      conversion: revenue.conversionRate - prevRevenue.conversionRate,
    };

    return {
      period,
      revenue,
      orders,
      topProducts,
      criticalStock,
      activeCustomers,
      topCustomers,
      series,
      trends,
    };
  },
};
