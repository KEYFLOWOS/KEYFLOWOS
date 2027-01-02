import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Creates a Prisma extension for soft-deleting records.
 * @param models - An array of model names that should have soft-delete enabled.
 */
export function softDelete(models: Prisma.ModelName[], baseClient?: PrismaClient) {
  const withNotDeleted = (args: unknown) => {
    const a = (args ?? {}) as Record<string, unknown>;
    const existingWhere =
      a.where && typeof a.where === "object" && !Array.isArray(a.where)
        ? (a.where as Record<string, unknown>)
        : {};
    return { ...a, where: { ...existingWhere, deletedAt: null } } as any;
  };

  const makeHandlers = (getTargetClient: () => any) => ({
    async delete({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      // Convert delete to update with deletedAt. Execute on baseClient when
      // provided so tenantIsolationExtension (chained BEFORE softDelete) has
      // already scoped — or intentionally opted out via skipTenantIsolation —
      // `args.where` without re-entering tenantIsolationExtension.update.
      const targetClient = getTargetClient();
      const modelClient = targetClient[model.charAt(0).toLowerCase() + model.slice(1)];
      return modelClient.update({
        where: args.where,
        data: { deletedAt: new Date() },
      });
    },
    async deleteMany({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      // Convert deleteMany to updateMany with deletedAt on baseClient (see above).
      const targetClient = getTargetClient();
      const modelClient = targetClient[model.charAt(0).toLowerCase() + model.slice(1)];
      return modelClient.updateMany({
        where: args.where,
        data: { deletedAt: new Date() },
      });
    },
    async findUnique({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      return query(withNotDeleted(args));
    },
    async findUniqueOrThrow({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      return query(withNotDeleted(args));
    },
    async findFirst({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      return query(withNotDeleted(args));
    },
    async findFirstOrThrow({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      return query(withNotDeleted(args));
    },
    async findMany({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      return query(withNotDeleted(args));
    },
    async count({ model, args, query }: any) {
      if (!model || !models.includes(model as Prisma.ModelName)) {
        return query(args);
      }
      return query(withNotDeleted(args));
    },
  });

  const buildObjectExtension = (
    targetOrResolver: PrismaClient | (() => PrismaClient),
    runUpdate?: <T>(fn: () => Promise<T>) => Promise<T>,
  ) => {
    const resolveTarget =
      typeof targetOrResolver === "function" ? targetOrResolver : () => targetOrResolver;
    const handlers = makeHandlers(resolveTarget);
    if (runUpdate) {
      const origDelete = handlers.delete;
      const origDeleteMany = handlers.deleteMany;
      handlers.delete = (params: any) => runUpdate(() => origDelete(params));
      handlers.deleteMany = (params: any) => runUpdate(() => origDeleteMany(params));
    }
    return Prisma.defineExtension({
      name: "soft-delete",
      query: {
        $allModels: handlers,
      },
    } as never);
  };

  const ext = baseClient
    ? buildObjectExtension(baseClient)
    : Prisma.defineExtension((client) => {
        return client.$extends({
          name: "soft-delete",
          query: {
            $allModels: makeHandlers(() => Prisma.getExtensionContext(client)),
          },
        });
      });

  return Object.assign(ext, {
    forClient: (
      targetOrResolver: PrismaClient | (() => PrismaClient),
      runUpdate?: <T>(fn: () => Promise<T>) => Promise<T>,
    ) => buildObjectExtension(targetOrResolver, runUpdate),
  });
}
