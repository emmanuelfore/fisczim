/**
 * Supabase compatibility surface.
 *
 * Mobile authentication is handled by the FieldPOS API client in auth.ts.
 * This small no-op surface is kept temporarily for legacy screens that still
 * call the old methods; it never initializes a Supabase client or makes a
 * Supabase network request.
 */
const noOp = {
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    signOut: async () => ({ error: null }),
    onAuthStateChange: (_event: any, _session: any) => ({ data: { subscription: { unsubscribe: () => {} } } }),
    updateUser: async () => ({ data: null, error: null }),
    resetPasswordForEmail: async () => ({ data: null, error: null }),
  },
  functions: { invoke: async () => ({ data: null, error: null }) },
};

export const supabase = noOp;
