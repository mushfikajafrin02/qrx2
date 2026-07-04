import { useEffect, useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import {
  useListPaymentGateways, useUpdatePaymentGateway, getListPaymentGatewaysQueryKey,
  type PaymentGateway, type PaymentGatewayInput,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { CreditCard, Wallet } from "lucide-react";

const GATEWAYS: { key: PaymentGateway["gateway"]; label: string; description: string }[] = [
  { key: "sslcommerz", label: "SSLCommerz", description: "Card, mobile banking & internet banking aggregator" },
  { key: "bkash", label: "bKash", description: "Mobile financial service" },
  { key: "nagad", label: "Nagad", description: "Mobile financial service" },
  { key: "rocket", label: "Rocket (DBBL)", description: "Mobile financial service" },
  { key: "bangla_qr", label: "Bangla QR Code", description: "Bangladesh interoperable QR payment" },
];

type Draft = {
  apiKey: string;
  secretKey: string;
  merchantId: string;
  mode: "sandbox" | "live";
  successUrl: string;
  failedUrl: string;
  callbackUrl: string;
};

const emptyDraft: Draft = { apiKey: "", secretKey: "", merchantId: "", mode: "sandbox", successUrl: "", failedUrl: "", callbackUrl: "" };

function GatewayCard({ gateway, label, description, data, onSaved }: {
  gateway: PaymentGateway["gateway"];
  label: string;
  description: string;
  data: PaymentGateway | undefined;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [initialized, setInitialized] = useState(false);
  const updateMut = useUpdatePaymentGateway();

  useEffect(() => {
    if (data && !initialized) {
      setDraft({
        apiKey: data.apiKey ?? "",
        secretKey: "",
        merchantId: data.merchantId ?? "",
        mode: data.mode,
        successUrl: data.successUrl ?? "",
        failedUrl: data.failedUrl ?? "",
        callbackUrl: data.callbackUrl ?? "",
      });
      setInitialized(true);
    }
  }, [data, initialized]);

  const handleSave = async () => {
    const body: PaymentGatewayInput = {
      apiKey: draft.apiKey,
      merchantId: draft.merchantId,
      mode: draft.mode,
      successUrl: draft.successUrl,
      failedUrl: draft.failedUrl,
      callbackUrl: draft.callbackUrl,
      ...(draft.secretKey ? { secretKey: draft.secretKey } : {}),
    };
    try {
      await updateMut.mutateAsync({ gateway, data: body });
      setDraft(d => ({ ...d, secretKey: "" }));
      toast({ title: `${label} settings saved` });
      onSaved();
    } catch {
      toast({ title: `Failed to save ${label} settings`, variant: "destructive" });
    }
  };

  const handleToggle = async (enabled: boolean) => {
    try {
      await updateMut.mutateAsync({ gateway, data: { enabled } });
      toast({ title: `${label} ${enabled ? "enabled" : "disabled"}` });
      onSaved();
    } catch {
      toast({ title: `Failed to toggle ${label}`, variant: "destructive" });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center justify-between">
          <span className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-primary" />{label}</span>
            <span className="text-xs font-normal text-muted-foreground">{description}</span>
          </span>
          <div className="flex items-center gap-2">
            <Badge variant={data?.enabled ? "default" : "secondary"}>{data?.enabled ? "Enabled" : "Disabled"}</Badge>
            <Switch checked={data?.enabled ?? false} disabled={updateMut.isPending} onCheckedChange={handleToggle} />
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>API Key</Label>
            <Input value={draft.apiKey} onChange={e => setDraft(d => ({ ...d, apiKey: e.target.value }))} placeholder="API key" />
          </div>
          <div className="space-y-1.5">
            <Label>Secret Key {data?.secretConfigured && <span className="text-xs text-muted-foreground">(leave blank to keep)</span>}</Label>
            <Input type="password" value={draft.secretKey} onChange={e => setDraft(d => ({ ...d, secretKey: e.target.value }))} placeholder="••••••••" autoComplete="new-password" />
          </div>
          <div className="space-y-1.5">
            <Label>Merchant ID</Label>
            <Input value={draft.merchantId} onChange={e => setDraft(d => ({ ...d, merchantId: e.target.value }))} placeholder="Merchant ID" />
          </div>
          <div className="space-y-1.5">
            <Label>Mode</Label>
            <Select value={draft.mode} onValueChange={v => setDraft(d => ({ ...d, mode: v as "sandbox" | "live" }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="sandbox">Sandbox</SelectItem>
                <SelectItem value="live">Live</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Success URL</Label>
            <Input value={draft.successUrl} onChange={e => setDraft(d => ({ ...d, successUrl: e.target.value }))} placeholder="https://yourdomain.com/payment/success" />
          </div>
          <div className="space-y-1.5">
            <Label>Failed URL</Label>
            <Input value={draft.failedUrl} onChange={e => setDraft(d => ({ ...d, failedUrl: e.target.value }))} placeholder="https://yourdomain.com/payment/failed" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Callback URL</Label>
            <Input value={draft.callbackUrl} onChange={e => setDraft(d => ({ ...d, callbackUrl: e.target.value }))} placeholder="https://yourdomain.com/api/payment/callback" />
          </div>
        </div>
        <Button onClick={handleSave} disabled={updateMut.isPending}>Save {label} Settings</Button>
      </CardContent>
    </Card>
  );
}

export default function AdminPaymentGatewaysPage() {
  const queryClient = useQueryClient();
  const { data: gateways } = useListPaymentGateways();

  const refetchGateways = () => queryClient.invalidateQueries({ queryKey: getListPaymentGatewaysQueryKey() });

  return (
    <DashboardLayout role="admin">
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CreditCard className="h-6 w-6" />Payment Gateways</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Configure your live payment gateway credentials here. SSLCommerz is wired into doctor subscription
            payments — once enabled with a valid API key and secret key below, doctors can pay online during
            registration and from their profile. Manual payment stays available as a fallback regardless of
            gateway status (see System Settings → Subscription Billing).
          </p>
        </div>

        {GATEWAYS.map(g => (
          <GatewayCard
            key={g.key}
            gateway={g.key}
            label={g.label}
            description={g.description}
            data={gateways?.find(row => row.gateway === g.key)}
            onSaved={refetchGateways}
          />
        ))}
      </div>
    </DashboardLayout>
  );
}
