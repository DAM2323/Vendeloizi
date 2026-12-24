// Stand-ins for the request scope that Next.js provides to server code.
export type Jar = Map<string, string>;

let current: Jar = new Map();

export async function withJar<T>(jar: Jar, run: () => Promise<T>): Promise<T> {
  const previous = current;
  current = jar;
  try {
    return await run();
  } finally {
    current = previous;
  }
}

export const headersMock = {
  cookies: async () => {
    const jar = current;
    return {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string) => {
        if (value) jar.set(name, value);
        else jar.delete(name);
      },
    };
  },
};

export const cacheMock = { revalidatePath: () => undefined };
