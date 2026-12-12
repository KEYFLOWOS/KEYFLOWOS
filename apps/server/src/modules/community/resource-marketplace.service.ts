import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { NetworkActivityService } from './network-activity.service';
import { CatalogService } from '../catalog/catalog.service';

const businessSelect = {
  id: true, name: true, logoUrl: true, headline: true, industry: true, slug: true,
};

const RESOURCE_TYPES = ['TEMPLATE', 'PROMPT_LIBRARY', 'PROCESS_DOC', 'EDU_CONTENT', 'CANVA_KIT', 'OTHER'] as const;

/**
 * V1-AR-ACCESS-2 (C-4): a resource is free when it is marked free or has no
 * price. A paid resource's downloadUrl is its content: it is served only to the
 * publishing business (listForBusiness, and its own download), because no
 * purchase path exists yet to record a paid download.
 */
function isFreeResource(product: { isFree?: boolean | null; price?: unknown }): boolean {
  return product.isFree === true || !(Number(product.price) > 0);
}

function withoutPaidContent<T extends { isFree?: boolean | null; price?: unknown; compareAtPrice?: unknown; downloadUrl?: string | null; businessId?: string }>(
  product: T,
  viewerBusinessId?: string | null,
): T {
  const needsPrice = product.price !== undefined && typeof product.price !== 'number';
  const needsCompareAt =
    product.compareAtPrice !== undefined && product.compareAtPrice !== null && typeof product.compareAtPrice !== 'number';
  const normalized =
    needsPrice || needsCompareAt
      ? ({
          ...product,
          ...(product.price !== undefined ? { price: Number(product.price) } : {}),
          ...(product.compareAtPrice !== undefined
            ? { compareAtPrice: product.compareAtPrice != null ? Number(product.compareAtPrice) : null }
            : {}),
        } as T)
      : product;
  if (isFreeResource(normalized) || (viewerBusinessId && normalized.businessId === viewerBusinessId)) return normalized;
  return { ...normalized, downloadUrl: null };
}

@Injectable()
export class ResourceMarketplaceService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(NetworkActivityService) private readonly activity: NetworkActivityService,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  async publish(businessId: string, input: {
    name: string;
    description?: string;
    price: number;
    currency?: string;
    resourceType: typeof RESOURCE_TYPES[number];
    downloadUrl: string;
    previewUrl?: string;
    licenseTerms?: string;
    isFree?: boolean;
    fileSize?: number;
    imageUrl?: string;
  }) {
    if (!RESOURCE_TYPES.includes(input.resourceType as any)) {
      return { error: 'Invalid resource type' };
    }
    const isFree = input.isFree ?? input.price === 0;

    const product = await this.catalog.createProduct({
      businessId,
      name: input.name,
      description: input.description ?? null,
      price: isFree ? 0 : input.price,
      currency: input.currency ?? 'TTD',
      category: 'PRODUCT',
      imageUrl: input.imageUrl ?? null,
      isActive: true,
      resourceType: input.resourceType,
      downloadUrl: input.downloadUrl,
      previewUrl: input.previewUrl ?? null,
      licenseTerms: input.licenseTerms ?? null,
      isFree,
      fileSize: input.fileSize ?? null,
      fulfillmentModel: 'manual',
      inventoryMode: 'virtual',
    });

    await this.activity.log({
      actorBusinessId: businessId,
      type: 'RESOURCE_PUBLISHED',
      refType: 'product',
      refId: product.id,
      title: `New resource: ${product.name}`,
      body: product.description ?? undefined,
      metadata: { resourceType: product.resourceType, price: product.price, currency: product.currency, isFree },
    }).catch(() => {});

    return product;
  }

  async list(filters?: {
    resourceType?: string;
    search?: string;
    isFree?: boolean;
    businessId?: string;
    page?: number;
    limit?: number;
  }) {
    const where: any = {
      deletedAt: null,
      isActive: true,
      resourceType: { not: null },
    };
    if (filters?.resourceType) where.resourceType = filters.resourceType;
    if (filters?.businessId) where.businessId = filters.businessId;
    if (typeof filters?.isFree === 'boolean') where.isFree = filters.isFree;
    if (filters?.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const page = filters?.page ?? 1;
    const limit = filters?.limit ?? 24;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.prisma.client.product.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          business: { select: businessSelect },
          _count: { select: { resourceDownloads: true } },
        },
        skip,
        take: limit,
      }),
      this.prisma.client.product.count({ where }),
    ]);

    return { data: data.map((p) => withoutPaidContent(p)), total, page, limit };
  }

  async getById(productId: string) {
    const product = await this.prisma.client.product.findFirst({
      where: { id: productId, resourceType: { not: null }, deletedAt: null, isActive: true },
      include: {
        business: { select: businessSelect },
        _count: { select: { resourceDownloads: true } },
      },
    });
    return product ? withoutPaidContent(product) : null;
  }

  async listForBusiness(businessId: string) {
    return this.prisma.client.product.findMany({
      where: { businessId, resourceType: { not: null }, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { resourceDownloads: true } } },
    });
  }

  /**
   * V1-AR-ACCESS-2 (C-4): records a download of an active resource that is
   * free, or that the downloading business published itself, at pricePaid 0.
   * A paid resource of another business is refused (402) and nothing is
   * written: no purchase path exists, so no download row may carry a price
   * that was not paid.
   */
  async recordDownload(downloaderBusinessId: string, productId: string, source?: string) {
    const product = await this.prisma.client.product.findFirst({
      where: { id: productId, resourceType: { not: null }, deletedAt: null, isActive: true },
    });
    if (!product) return { error: 'Resource not found' };
    if (!product.downloadUrl) return { error: 'Resource has no download URL' };
    if (!isFreeResource(product) && product.businessId !== downloaderBusinessId) {
      throw new HttpException('This resource is paid; it can be downloaded once it has been purchased', HttpStatus.PAYMENT_REQUIRED);
    }

    const download = await this.prisma.client.resourceDownload.create({
      data: {
        productId,
        downloaderBusinessId,
        pricePaid: 0,
        currency: product.currency,
        source: source ?? null,
      },
    });

    return { download, downloadUrl: product.downloadUrl, licenseTerms: product.licenseTerms };
  }

  async listMyDownloads(businessId: string) {
    const rows = await this.prisma.client.resourceDownload.findMany({
      where: { downloaderBusinessId: businessId },
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          include: { business: { select: businessSelect } },
        },
      },
    });
    // V1-AR-ACCESS-2 (C-4): a paid resource's content stays with its publisher.
    return rows.map((row) => (row.product ? { ...row, product: withoutPaidContent(row.product, businessId) } : row));
  }
}
