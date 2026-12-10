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
import { AuthPageLayout } from "@/pages/auth/AuthPageLayout";
import { apiFetch } from "@/lib/api";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";

const resetPasswordSchema = z
  .object({
    newPassword: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

type ResetPasswordForm = z.infer<typeof resetPasswordSchema>;

export default function ResetPasswordPage() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);


  // Extract token from URL query params
  const searchParams = new URLSearchParams(window.location.search);
  const token = searchParams.get("token");

  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      newPassword: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(data: ResetPasswordForm) {
    if (!token) {
      toast({
        title: "Error",
        description: "Invalid or missing reset token",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await apiFetch("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword: data.newPassword }),
      });

      toast({
        title: "Password updated",
        description:
          "Your password has been successfully reset. You can now login.",
      });

      // Redirect to login after short delay
      setTimeout(() => {
        setLocation("/auth");
      }, 2000);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to reset password",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthPageLayout>
      {!token ? (
        <div className="space-y-5">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-red-600">
              Error
            </p>
            <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-fs-navy">
              Invalid Link
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              The password reset link is invalid or missing a token.
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            className="h-12 w-full rounded-full border-2 border-fs-cobalt font-bold text-fs-cobalt hover:bg-fs-tint"
          >
            <Link href="/auth">Back to Login</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-8">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-fs-cobalt">
              Security
            </p>
            <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-fs-navy">
              Reset Password
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Enter your new password below.
            </p>
          </div>

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-5"
            >
              <FormField
                control={form.control}
                name="newPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                      New Password
                    </FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="New password"
                          className="h-12 rounded-xl border-fs-field-border bg-fs-field pl-4 pr-11 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
                          {...field}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-fs-cobalt"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold uppercase tracking-wider text-fs-navy">
                      Confirm Password
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder="Confirm new password"
                        className="h-12 rounded-xl border-fs-field-border bg-fs-field px-4 text-fs-navy focus-visible:border-fs-cobalt focus-visible:bg-white focus-visible:ring-fs-cobalt/20"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button
                type="submit"
                className="h-12 w-full rounded-full bg-gradient-to-b from-fs-cobalt to-fs-hover text-[15px] font-bold text-white hover:shadow-lg hover:shadow-fs-cobalt/25"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Resetting..." : "Reset Password"}
                {!isSubmitting && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>
            </form>
          </Form>
        </>
      )}
    </AuthPageLayout>
  );
}
