import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";
import { useBranding } from "@/hooks/use-branding";
import { apiFetch } from "@/lib/api";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";

const forgotPasswordSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

type ForgotPasswordForm = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordPage() {
  const { toast } = useToast();
  const { brand } = useBranding();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const lightSurfaceLogo = brand.loadingLogo || brand.logo;
  const darkSurfaceLogo = brand.logo;

  const form = useForm<ForgotPasswordForm>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  async function onSubmit(data: ForgotPasswordForm) {
    setIsSubmitting(true);
    try {
      await apiFetch("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify(data),
      });

      setIsSubmitted(true);
      toast({
        title: "Reset link sent",
        description:
          "If an account exists with this email, you will receive password reset instructions.",
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to send reset link",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen w-full bg-white text-[#0B1340] antialiased lg:grid-cols-12">
      {/* Left Deep Navy Brand Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0B1340] p-12 text-white lg:col-span-5 lg:flex xl:col-span-6 xl:p-16">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#0047FF]/30 blur-[110px]" />
          <div className="absolute -bottom-24 -right-24 h-56 w-56 rotate-45 bg-[#0047FF]" />
        </div>

        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center">
            <img
              src={darkSurfaceLogo}
              alt={brand.name}
              className="h-9 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="relative z-10 max-w-lg space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-blue-100">
            <ShieldCheck className="h-3.5 w-3.5 text-[#5C9BFF]" />
            Account Recovery
          </div>
          <h2 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-white">
            {brand.heroTitle}
          </h2>
          <p className="text-base leading-relaxed text-blue-100/80">
            {brand.heroSubtitle}
          </p>
        </div>

        <div className="relative z-10 text-xs text-blue-200/70">
          © {new Date().getFullYear()} {brand.name}. All rights reserved.
        </div>
      </div>

      {/* Right Crisp White Open Form Panel */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-12 lg:col-span-7 lg:px-16 xl:col-span-6 xl:px-24">
        <div>
          <Link href="/" className="inline-flex items-center lg:invisible">
            <img
              src={lightSurfaceLogo}
              alt={brand.name}
              className="h-8 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-[440px] py-10">
          <div className="mb-8">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#0047FF]">
              Password Reset
            </p>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-[#0B1340]">
              Forgot password
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Enter your email address and we&apos;ll send you a link to reset your password.
            </p>
          </div>

          {isSubmitted ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#DCE8FF] bg-[#F4F8FF] p-4 text-sm font-medium text-[#0B1340]">
                Check your email for the reset link.
              </div>
              <Button
                asChild
                variant="outline"
                className="h-12 w-full rounded-full border-2 border-[#0B1340] font-bold text-[#0B1340] hover:bg-[#0B1340] hover:text-white"
              >
                <Link href="/auth">Back to Login</Link>
              </Button>
            </div>
          ) : (
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-5"
              >
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs font-bold uppercase tracking-wider text-[#0B1340]">
                        Email
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter your email"
                          className="h-12 rounded-xl border-[#D6E4FF] bg-[#F8FAFF] px-4 text-[#0B1340] focus-visible:border-[#0047FF] focus-visible:bg-white focus-visible:ring-[#0047FF]/20"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  type="submit"
                  className="h-12 w-full rounded-full bg-[#0047FF] text-[15px] font-bold text-white shadow-lg shadow-[#0047FF]/25 hover:bg-[#0039CC]"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Sending..." : "Send Reset Link"}
                  {!isSubmitting && <ArrowRight className="ml-2 h-4 w-4" />}
                </Button>
                <div className="pt-2 text-center">
                  <Link
                    href="/auth"
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0047FF] hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Login
                  </Link>
                </div>
              </form>
            </Form>
          )}
        </div>

        <div className="text-center text-xs text-slate-400 lg:text-left">
          <Link href="/" className="font-semibold text-[#0B1340]/70 hover:text-[#0047FF]">
            ← Back to {brand.name}
          </Link>
        </div>
      </div>
    </div>
  );
}
