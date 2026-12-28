import { Inject, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../core/prisma/prisma.service';
import { LeadFormCreatedPayload, LeadFormSubmittedPayload } from '../../core/event-bus/events.types';
import { CONTACT_AGE_GROUPS } from '../crm/crm.constants';
import { contactPhoneRead, livePhoneKeyHolderIds, normalizeEmail } from '../crm/crm-duplicate.util';

const AGE_GROUP_VALUES = new Set<string>([...CONTACT_AGE_GROUPS]);

type LeadFormPhoneRead = ReturnType<typeof contactPhoneRead>;

type LeadFormTx = Pick<PrismaService['client'], 'contact' | 'leadFormSubmission'> & {
  $executeRawUnsafe?: (query: string, ...values: unknown[]) => Promise<number>;
};

@Injectable()
export class LeadFormsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  async listForms(businessId: string) {
    return this.prisma.client.leadForm.findMany({
      where: { businessId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { submissions: true } },
      },
    });
  }

  async getForm(businessId: string, id: string) {
    return this.prisma.client.leadForm.findFirst({
      where: { id, businessId, deletedAt: null },
      include: {
        submissions: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });
  }

  async getPublicForm(formId: string) {
    const form = await this.prisma.client.leadForm.findFirst({
      where: { id: formId, deletedAt: null, isActive: true },
      select: {
        id: true,
        name: true,
        description: true,
        fields: true,
        settings: true,
        business: {
          select: {
            name: true,
            logoUrl: true,
            primaryColor: true,
            secondaryColor: true,
            slug: true,
          },
        },
      },
    });
    if (!form) {
      throw new NotFoundException('Lead form not found or inactive');
    }
    return {
      id: form.id,
      name: form.name,
      description: form.description,
      fields: form.fields,
      settings: form.settings,
      businessName: form.business.name,
      logoUrl: form.business.logoUrl,
      primaryColor: form.business.primaryColor,
      secondaryColor: form.business.secondaryColor,
      businessSlug: form.business.slug,
    };
  }

  async createForm(input: {
    businessId: string;
    name: string;
    description?: string;
    fields: any;
    settings?: any;
  }) {
    const form = await this.prisma.client.leadForm.create({
      data: {
        businessId: input.businessId,
        name: input.name,
        description: input.description ?? null,
        fields: input.fields,
        settings: input.settings ?? null,
      },
    });
    this.events.emit('lead_form.created', { form, businessId: input.businessId } as LeadFormCreatedPayload);
    return form;
  }

  async updateForm(input: {
    businessId: string;
    id: string;
    name?: string;
    description?: string;
    fields?: any;
    settings?: any;
  }) {
    return this.prisma.client.leadForm.update({
      where: { id: input.id, businessId: input.businessId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.fields !== undefined && { fields: input.fields }),
        ...(input.settings !== undefined && { settings: input.settings }),
      },
    });
  }

  async deleteForm(businessId: string, id: string) {
    return this.prisma.client.leadForm.update({
      where: { id, businessId },
      data: { deletedAt: new Date() },
    });
  }

  async toggleActive(businessId: string, id: string) {
    const form = await this.prisma.client.leadForm.findFirst({
      where: { id, businessId, deletedAt: null },
    });

    if (!form) {
      throw new NotFoundException('Form not found');
    }

    return this.prisma.client.leadForm.update({
      where: { id, businessId },
      data: { isActive: !form.isActive },
    });
  }

  /**
   * FU-LEAD-FORM-DUPLICATE-RULE: match an existing live contact by normalized email first,
   * then by normalized phone under the business's country (E.164 key, legacy spelling keys,
   * or keyless legacy E.164 phone rows), so phone-only and second-email submissions reuse
   * the existing contact instead of creating a duplicate.
   */
  private async findExistingContact(
    tx: Pick<PrismaService['client'], 'contact'>,
    businessId: string,
    normalizedEmail: string | null,
    phoneRead: LeadFormPhoneRead | null,
    country: string | null,
  ) {
    if (normalizedEmail) {
      const byEmail = await tx.contact.findFirst({
        where: {
          businessId,
          deletedAt: null,
          OR: [{ emailNormalized: normalizedEmail }, { email: normalizedEmail }],
        },
        orderBy: { createdAt: 'asc' },
      });
      if (byEmail) return byEmail;
    }

    if (phoneRead && (phoneRead.e164 || phoneRead.phoneNormalized)) {
      const [holderId] = await livePhoneKeyHolderIds(tx, businessId, phoneRead, country);
      if (holderId) {
        const byPhoneKey = await tx.contact.findFirst({
          where: { id: holderId, businessId, deletedAt: null },
        });
        if (byPhoneKey) return byPhoneKey;
      }
      if (phoneRead.e164) {
        const keyless = await tx.contact.findFirst({
          where: { businessId, deletedAt: null, phoneNormalized: null, phone: phoneRead.e164 },
          orderBy: { createdAt: 'asc' },
        });
        if (keyless) return keyless;
      }
    }

    return null;
  }

  async submitForm(formId: string, data: Record<string, any>, source?: string, ipAddress?: string) {
    const form = await this.prisma.client.leadForm.findFirst({
      where: { id: formId, deletedAt: null, isActive: true },
    });

    if (!form) {
      throw new NotFoundException('Form not found or inactive');
    }

    const fields = form.fields as any[];
    let ageGroupFieldName: string | null = null;
    if (Array.isArray(fields)) {
      for (const field of fields) {
        if (field.required && !data[field.name]) {
          throw new BadRequestException(`Field "${field.label || field.name}" is required`);
        }
        if (field.type === 'ageGroup') {
          ageGroupFieldName = field.name;
          const value = data[field.name];
          if (value !== undefined && value !== null && value !== '' && !AGE_GROUP_VALUES.has(String(value))) {
            throw new BadRequestException(`Field "${field.label || field.name}" has an invalid age group value`);
          }
        }
      }
    }

    const rawEmail = typeof data.email === 'string' ? data.email : typeof data.Email === 'string' ? data.Email : null;
    const email = rawEmail?.trim() || null;
    const normalizedEmail = normalizeEmail(email);
    const firstName = data.firstName || data.first_name || data.name || data.Name;
    const lastName = data.lastName || data.last_name;
    const rawPhone = typeof data.phone === 'string' ? data.phone : typeof data.Phone === 'string' ? data.Phone : null;
    const trimmedPhone = rawPhone?.trim() || null;
    const rawAgeGroup = ageGroupFieldName ? data[ageGroupFieldName] : (data.ageGroup || data.age_group);
    const ageGroup = rawAgeGroup && AGE_GROUP_VALUES.has(String(rawAgeGroup)) ? String(rawAgeGroup) : null;

    let country: string | null = null;
    if (trimmedPhone) {
      const business = await this.prisma.client.business.findUnique({
        where: { id: form.businessId },
        select: { country: true },
      });
      country = business?.country ?? null;
    }
    const phoneRead = trimmedPhone ? contactPhoneRead(trimmedPhone, country) : null;

    const result = await this.prisma.client.$transaction(async (rawTx) => {
      const tx = rawTx as unknown as LeadFormTx;
      let contactId: string | null = null;

      if (normalizedEmail || phoneRead?.phoneNormalized) {
        const existing = await this.findExistingContact(tx, form.businessId, normalizedEmail, phoneRead, country);

        if (existing) {
          contactId = existing.id;
          if (ageGroup && !existing.ageGroup) {
            await tx.contact.update({ where: { id: existing.id }, data: { ageGroup } });
          }
        } else {
          const canSavepoint = typeof tx.$executeRawUnsafe === 'function';
          if (canSavepoint) {
            await tx.$executeRawUnsafe!('SAVEPOINT sp_lead_form_contact');
          }
          try {
            const contact = await tx.contact.create({
              data: {
                businessId: form.businessId,
                email: email ?? null,
                emailNormalized: normalizedEmail,
                firstName: firstName ?? null,
                lastName: lastName ?? null,
                phone: phoneRead?.phone ?? trimmedPhone ?? null,
                phoneNormalized: phoneRead?.phoneNormalized ?? null,
                ageGroup: ageGroup ?? null,
                source: 'LEAD_FORM',
                sourceDetail: form.name,
                status: 'LEAD',
              },
            });
            if (canSavepoint) {
              await tx.$executeRawUnsafe!('RELEASE SAVEPOINT sp_lead_form_contact');
            }
            contactId = contact.id;
          } catch (err: unknown) {
            const code = (err as { code?: unknown } | null)?.code;
            if (code === 'P2002') {
              if (canSavepoint) {
                await tx.$executeRawUnsafe!('ROLLBACK TO SAVEPOINT sp_lead_form_contact');
                await tx.$executeRawUnsafe!('RELEASE SAVEPOINT sp_lead_form_contact');
              }
              const raced = await this.findExistingContact(tx, form.businessId, normalizedEmail, phoneRead, country);
              contactId = raced?.id ?? null;
            } else {
              throw err;
            }
          }
        }
      }

      const submission = await tx.leadFormSubmission.create({
        data: {
          formId,
          businessId: form.businessId,
          data,
          contactId,
          source: source ?? 'web',
          ipAddress: ipAddress ?? null,
        },
      });

      return { submission, contactId };
    });

    this.events.emit('lead_form.submitted', { submission: result.submission, form, businessId: form.businessId, contactId: result.contactId } as LeadFormSubmittedPayload);

    const settings = form.settings as any;
    return {
      success: true,
      message: settings?.thankYouMessage ?? 'Thank you for your submission!',
      redirectUrl: settings?.redirectUrl ?? null,
    };
  }

  async listSubmissions(businessId: string, formId: string) {
    return this.prisma.client.leadFormSubmission.findMany({
      where: { businessId, formId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
