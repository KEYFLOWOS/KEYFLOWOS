import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CatalogService } from '../catalog/catalog.service';
import { ConnectorCredentialsService } from '../../core/connectors/connector-credentials.service';
import { contactStatusForExternalCustomer, isContactStatus } from '../crm/crm.constants';
import { mergeOrderMetadataKeys } from '../marketplace/order-metadata';

export interface ShopifyCredentials {
  shopDomain: string;
  accessToken: string;
  apiVersion?: string;
}

export interface ShopifyProduct {
  id: number;
  title: string;
  body_html?: string;
  vendor?: string;
  product_type?: string;
  variants: Array<{
    id: number;
    title: string;
    price: string;
    sku?: string;
    inventory_quantity?: number;
  }>;
  images: Array<{ src: string }>;
  tags?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ShopifyOrder {
  id: number;
  name: string;
  email: string;
  financial_status: string;
  fulfillment_status: string | null;
  total_price: string;
  currency: string;
  created_at: string;
  customer?: {
    id: number;
    email: string;
    first_name: string;
    last_name: string;
    phone?: string;
  };
  line_items: Array<{
    product_id: number | null;
    variant_id: number | null;
    title: string;
    quantity: number;
    price: string;
  }>;
}

export interface ShopifyCustomer {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string;
  default_address?: {
    address1?: string;
    city?: string;
    province?: string;
    country?: string;
    zip?: string;
  };
  orders_count: number;
  total_spent: string;
  created_at: string;
}

@Injectable()
export class ShopifyService {
  private readonly logger = new Logger(ShopifyService.name);
  private readonly DEFAULT_API_VERSION = '2024-04';

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Optional() @Inject(ConnectorCredentialsService) private readonly credentials?: ConnectorCredentialsService,
  ) {}

  private async getCredentials(businessId: string): Promise<ShopifyCredentials | null> {
    if (this.credentials) {
      const encrypted = await this.credentials.getCredentials(businessId, 'shopify');
      if (encrypted?.shopDomain && encrypted?.accessToken) {
        return {
          shopDomain: encrypted.shopDomain,
          accessToken: encrypted.accessToken,
          apiVersion: encrypted.apiVersion ?? this.DEFAULT_API_VERSION,
        };
      }
    }

    const status = await this.prisma.client.connectorStatus.findUnique({
      where: { businessId_connectorType: { businessId, connectorType: 'shopify' } },
    });

    if (!status?.metadata || status.status === 'disconnected') return null;
    const meta =
      typeof status.metadata === 'object' && !Array.isArray(status.metadata)
        ? (status.metadata as Partial<ShopifyCredentials>)
        : null;
    if (!meta?.shopDomain || !meta?.accessToken) return null;

    return {
      shopDomain: meta.shopDomain,
      accessToken: meta.accessToken,
      apiVersion: meta.apiVersion ?? this.DEFAULT_API_VERSION,
    };
  }

  private static readonly SHOPIFY_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/i;
  private static readonly SHOPIFY_API_VERSION_RE = /^\d{4}-\d{2}$/;

  private async shopifyRequest<T>(
    creds: ShopifyCredentials,
    endpoint: string,
    method: 'GET' | 'POST' = 'GET',
    body?: Record<string, unknown>,
  ): Promise<T> {
    const domain = String(creds.shopDomain || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    if (!ShopifyService.SHOPIFY_DOMAIN_RE.test(domain)) {
      throw new Error('Invalid Shopify store domain (must be *.myshopify.com)');
    }
    const apiVersion = creds.apiVersion ?? this.DEFAULT_API_VERSION;
    if (!ShopifyService.SHOPIFY_API_VERSION_RE.test(apiVersion)) {
      throw new Error('Invalid Shopify API version');
    }
    const url = `https://${domain}/admin/api/${apiVersion}/${endpoint}`;

    const res = await fetch(url, {
      method,
      redirect: 'error',
      headers: {
        'X-Shopify-Access-Token': creds.accessToken,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      this.logger.warn(`Shopify API ${res.status} for ${domain}: ${text.slice(0, 200)}`);
      throw new Error(`Shopify API error ${res.status}`);
    }

    return res.json() as Promise<T>;
  }

  async testConnection(businessId: string): Promise<{ success: boolean; shopName?: string; error?: string }> {
    try {
      const creds = await this.getCredentials(businessId);
      if (!creds) return { success: false, error: 'Shopify not configured' };

      const data = await this.shopifyRequest<{ shop: { name: string; domain: string } }>(creds, 'shop.json');
      return { success: true, shopName: data.shop.name };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async syncProducts(businessId: string, options?: { sinceId?: number; limit?: number }): Promise<{ imported: number; updated: number }> {
    const creds = await this.getCredentials(businessId);
    if (!creds) throw new Error('Shopify not configured');

    const limit = options?.limit ?? 50;
    const endpoint = `products.json?limit=${limit}${options?.sinceId ? `&since_id=${options.sinceId}` : ''}`;

    const data = await this.shopifyRequest<{ products: ShopifyProduct[] }>(creds, endpoint);
    let imported = 0;
    let updated = 0;

    for (const product of data.products) {
      for (const variant of product.variants) {
        const shopifyVariantId = `shopify:${variant.id}`;
        const trimmedSku = typeof variant.sku === 'string' && variant.sku.trim().length > 0 ? variant.sku.trim() : null;
        // Wave 5A (SKU duplication fix): previously searched ONLY sku=`shopify:${variant.id}`
        // while writing `sku: variant.sku ?? shopifyVariantId`, duplicating every variant with a
        // real SKU on every sync. Match by stable Shopify variant ID in executionMeta OR SKU.
        const existing = await this.prisma.client.product.findFirst({
          where: {
            businessId,
            deletedAt: null,
            OR: [
              { executionMeta: { path: ['shopifyVariantId'], equals: variant.id } },
              { sku: shopifyVariantId },
              ...(trimmedSku ? [{ sku: trimmedSku }] : []),
            ],
          },
        });

        const productData: Parameters<CatalogService['createProduct']>[0] = {
          businessId,
          name: `${product.title}${product.variants.length > 1 ? ` — ${variant.title}` : ''}`,
          description: product.body_html?.replace(/<[^>]+>/g, '') ?? '',
          sku: trimmedSku ?? shopifyVariantId,
          price: parseFloat(variant.price) || 0,
          category: product.product_type || 'PRODUCT',
          isActive: product.status === 'active',
          imageUrl: product.images[0]?.src ?? null,
          executionMeta: {
            shopifyProductId: product.id,
            shopifyVariantId: variant.id,
            vendor: product.vendor,
            inventoryQuantity: variant.inventory_quantity,
            tags: product.tags ? product.tags.split(',').map((t: string) => t.trim()) : [],
          },
        };

        if (existing) {
          await this.catalog.updateProduct({
            ...productData,
            businessId,
            productId: existing.id,
          });
          updated++;
        } else {
          await this.catalog.createProduct(productData);
          imported++;
        }
      }
    }

    this.events.emit('shopify.products_synced', { businessId, imported, updated });
    return { imported, updated };
  }

  async syncOrders(businessId: string, options?: { sinceId?: number; limit?: number }): Promise<{ imported: number; updated: number }> {
    const creds = await this.getCredentials(businessId);
    if (!creds) throw new Error('Shopify not configured');

    const limit = options?.limit ?? 50;
    const endpoint = `orders.json?status=any&limit=${limit}${options?.sinceId ? `&since_id=${options.sinceId}` : ''}`;

    const data = await this.shopifyRequest<{ orders: ShopifyOrder[] }>(creds, endpoint);
    let imported = 0;
    let updated = 0;

    for (const order of data.orders) {
      const existing = await this.prisma.client.marketplaceOrder.findFirst({
        where: { businessId, metadata: { path: ['shopifyOrderId'], equals: order.id } },
      });

      // Resolve or create customer
      let customerName = order.customer ? `${order.customer.first_name} ${order.customer.last_name}`.trim() : 'Guest';
      if (!customerName) customerName = 'Guest';

      if (order.customer?.email) {
        const contact = await this.prisma.client.contact.findFirst({
          where: { businessId, email: order.customer.email },
        });
        if (!contact) {
          await this.prisma.client.contact.create({
            data: {
              businessId,
              firstName: order.customer.first_name || 'Shopify',
              lastName: order.customer.last_name || 'Customer',
              email: order.customer.email,
              phone: order.customer.phone || null,
              // A Shopify order makes its customer a client (CF-49: canonical vocabulary only).
              status: contactStatusForExternalCustomer(1),
              source: 'shopify',
              custom: { shopifyCustomerId: order.customer.id },
            },
          });
        } else if (!isContactStatus(contact.status)) {
          // CR-1: a status outside the vocabulary (the 'CUSTOMER' this adapter
          // used to write) reaches no canonical reader; an order makes it CLIENT.
          // A status in the vocabulary is the business's and is never touched.
          await this.prisma.client.contact.update({
            where: { id: contact.id },
            data: { status: contactStatusForExternalCustomer(1) },
          });
        }
      }

      const metadataPatch: Record<string, unknown> = {
        shopifyOrderId: order.id,
        lineItems: order.line_items,
        financialStatus: order.financial_status,
        fulfillmentStatus: order.fulfillment_status,
        source: 'shopify',
      };
      const columnData = {
        businessId,
        orderNumber: order.name,
        customerName,
        customerEmail: order.email || order.customer?.email || null,
        total: parseFloat(order.total_price) || 0,
        currency: order.currency,
        paymentStatus: this.mapPaymentStatus(order.financial_status),
      };

      if (existing) {
        await this.prisma.client.$transaction(async (tx) => {
          await tx.marketplaceOrder.update({
            where: { id: existing.id },
            data: columnData,
          });
          await mergeOrderMetadataKeys(tx, businessId, existing.id, metadataPatch);
        });
        updated++;
      } else {
        await this.prisma.client.marketplaceOrder.create({
          data: {
            ...columnData,
            metadata: metadataPatch as Prisma.InputJsonValue,
          },
        });
        imported++;
      }
    }

    this.events.emit('shopify.orders_synced', { businessId, imported, updated });
    return { imported, updated };
  }

  async syncCustomers(businessId: string, options?: { sinceId?: number; limit?: number }): Promise<{ imported: number; updated: number }> {
    const creds = await this.getCredentials(businessId);
    if (!creds) throw new Error('Shopify not configured');

    const limit = options?.limit ?? 50;
    const endpoint = `customers.json?limit=${limit}${options?.sinceId ? `&since_id=${options.sinceId}` : ''}`;

    const data = await this.shopifyRequest<{ customers: ShopifyCustomer[] }>(creds, endpoint);
    let imported = 0;
    let updated = 0;

    for (const customer of data.customers) {
      const existing = await this.prisma.client.contact.findFirst({
        where: {
          businessId,
          OR: [
            { email: customer.email },
            { custom: { path: ['shopifyCustomerId'], equals: customer.id } },
          ],
        },
      });

      const contactData = {
        businessId,
        firstName: customer.first_name || 'Shopify',
        lastName: customer.last_name || 'Customer',
        email: customer.email,
        phone: customer.phone || null,
        source: 'shopify',
        addressLine1: customer.default_address?.address1 || null,
        city: customer.default_address?.city || null,
        country: customer.default_address?.country || null,
        custom: {
          shopifyCustomerId: customer.id,
          shopifyTotalSpent: customer.total_spent,
          shopifyOrdersCount: customer.orders_count,
        } as Prisma.InputJsonValue,
      };

      // CF-49: Shopify maps a NEW contact into the canonical vocabulary and
      // never overwrites an existing contact's canonical status (it used to
      // write 'CUSTOMER', or downgrade a PROSPECT/CLIENT to 'LEAD' on every
      // sync). CR-1: an existing status OUTSIDE the vocabulary (the 'CUSTOMER'
      // this adapter used to write) is mapped into it, so the contact reaches
      // the readers of CLIENT again.
      if (existing) {
        await this.prisma.client.contact.update({
          where: { id: existing.id },
          data: isContactStatus(existing.status)
            ? contactData
            : { ...contactData, status: contactStatusForExternalCustomer(customer.orders_count) },
        });
        updated++;
      } else {
        await this.prisma.client.contact.create({
          data: { ...contactData, status: contactStatusForExternalCustomer(customer.orders_count) },
        });
        imported++;
      }
    }

    this.events.emit('shopify.customers_synced', { businessId, imported, updated });
    return { imported, updated };
  }

  private mapPaymentStatus(financial: string): string {
    if (financial === 'paid') return 'PAID';
    if (financial === 'pending') return 'UNPAID';
    if (financial === 'refunded') return 'REFUNDED';
    if (financial === 'partially_paid') return 'PARTIAL';
    return 'UNPAID';
  }
}
