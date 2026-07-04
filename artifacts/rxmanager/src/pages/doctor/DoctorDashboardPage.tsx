import { useState, useEffect, useRef } from "react";
import { useListAppointments, useListQueue, useGetDoctorProfile, useUpdateDoctorStatus, useGetAppSettings, useGetDoctorSubscription, usePayDoctorSubscriptionSslcommerz } from "@workspace/api-client-react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Users, Activity, Clock, ChevronRight, Wifi, WifiOff, Coffee, Palmtree, Timer, Play, Square, ClipboardPlus, Megaphone, CreditCard, AlertTriangle } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";

const STATUS_OPTIONS = [
  { value: "online", label: "Online", icon: Wifi, color: "bg-green-500", text: "text-green-700", bg: "bg-green-50 border-green-200 hover:bg-green-100" },
  { value: "busy", label: "Busy", icon: Coffee, color: "bg-amber-500", text: "text-amber-700", bg: "bg-amber-50 border-amber-200 hover:bg-amber-100" },
  { value: "vacation", label: "Vacation", icon: Palmtree, color: "bg-blue-500", text: "text-blue-700", bg: "bg-blue-50 border-blue-200 hover:bg-blue-100" },
  { value: "offline", label: "Offline", icon: WifiOff, color: "bg-gray-400", text: "text-gray-700", bg: "bg-gray-50 border-gray-200 hover:bg-gray-100" },
] as const;

export default function DoctorDashboardPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const today = new Date().toISOString().split("T")[0];
  const { data: doctor } = useGetDoctorProfile();
  const { data: appSettings } = useGetAppSettings();
  const { data: subscription } = useGetDoctorSubscription();
  const { data: apptData } = useListAppointments({ date: today, limit: 5 });
  const { data: queueData } = useListQueue({ doctorId: doctor?.id ?? 0, date: today });
  const updateStatus = useUpdateDoctorStatus();
  const payWithSslcommerz = usePayDoctorSubscriptionSslcommerz();
  const [paying, setPaying] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [breakEndTime, setBreakEndTime] = useState<Date | null>(null);
  const [breakMinLeft, setBreakMinLeft] = useState(0);
  const breakTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleStatusChange = async (status: string) => {
    setUpdatingStatus(status);
    try {
      await updateStatus.mutateAsync({ data: { status: status as "online" | "offline" | "busy" | "vacation" } });
      await queryClient.invalidateQueries({ queryKey: ["doctor", "profile"] });
      toast({ title: `Status set to ${status}` });
    } catch {
      toast({ title: "Failed to update status", variant: "destructive" });
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleBreak = async (minutes: number) => {
    const end = new Date(Date.now() + minutes * 60 * 1000);
    setBreakEndTime(end);
    setBreakMinLeft(minutes);
    setUpdatingStatus("busy");
    try {
      await updateStatus.mutateAsync({ data: { status: "busy", breakUntil: end.toISOString() } });
      await queryClient.invalidateQueries({ queryKey: ["doctor", "profile"] });
      toast({ title: `Break started`, description: `Status set to Busy for ${minutes} min` });
    } catch {
      toast({ title: "Failed to start break", variant: "destructive" });
    } finally {
      setUpdatingStatus(null);
    }
    if (breakTimerRef.current) clearInterval(breakTimerRef.current);
    breakTimerRef.current = setInterval(() => {
      const left = Math.ceil((end.getTime() - Date.now()) / 60000);
      if (left <= 0) {
        setBreakEndTime(null);
        setBreakMinLeft(0);
        if (breakTimerRef.current) clearInterval(breakTimerRef.current);
      } else {
        setBreakMinLeft(left);
      }
    }, 15000);
  };

  const endBreak = () => {
    setBreakEndTime(null);
    setBreakMinLeft(0);
    if (breakTimerRef.current) clearInterval(breakTimerRef.current);
    handleStatusChange("online");
  };

  useEffect(() => () => { if (breakTimerRef.current) clearInterval(breakTimerRef.current); }, []);

  const todayAppointments = apptData?.appointments || [];
  const waiting = queueData?.waiting || [];
  const serving = queueData?.serving?.[0];
  const allQueueEntries = [
    ...(queueData?.serving || []),
    ...(queueData?.waiting || []),
    ...(queueData?.seen || []),
    ...(queueData?.skipped || []),
  ];

  const stats = [
    { title: "Today's Appointments", value: apptData?.total ?? 0, icon: Calendar, color: "text-blue-600", bg: "bg-blue-50" },
    { title: "Waiting in Queue", value: waiting.length, icon: Users, color: "text-orange-600", bg: "bg-orange-50" },
    { title: "Currently Serving", value: serving ? `#${serving.serialNo}` : "—", icon: Activity, color: "text-green-600", bg: "bg-green-50" },
    { title: "Consultation Fee", value: doctor?.consultationFee ? `৳${doctor.consultationFee}` : "—", icon: Clock, color: "text-purple-600", bg: "bg-purple-50" },
  ];

  return (
    <DashboardLayout role="doctor">
      <div className="space-y-6">
        {appSettings?.noticeEnabled && appSettings.noticeText && (
          <div className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:p-4">
            <Megaphone className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-primary mb-0.5">Notice</p>
              <p className="text-sm text-foreground whitespace-pre-line break-words">{appSettings.noticeText}</p>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Welcome, {doctor?.name || "Doctor"}</h1>
            <p className="text-muted-foreground mt-1">Here's your practice overview for today</p>
          </div>
          {/* Online Status Toggle */}
          <Card className="w-full sm:w-auto shrink-0">
            <CardContent className="p-3">
              <p className="text-xs text-muted-foreground mb-2 font-medium">Your Status</p>
              <div className="flex gap-2 flex-wrap">
                {STATUS_OPTIONS.map(opt => {
                  const Icon = opt.icon;
                  const isCurrent = doctor?.onlineStatus === opt.value;
                  const isLoading = updatingStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => handleStatusChange(opt.value)}
                      disabled={isLoading || isCurrent}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all
                        ${isCurrent ? `${opt.bg} ${opt.text} border-2` : "bg-white border-gray-200 text-gray-500 hover:border-gray-300"}
                        disabled:opacity-60`}
                    >
                      <span className={`h-2 w-2 rounded-full ${isCurrent ? opt.color : "bg-gray-300"}`} />
                      <Icon className="h-3 w-3" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {/* Live session + Break controls */}
              <div className="flex items-center gap-2 mt-2.5 pt-2 border-t flex-wrap">
                <Button
                  variant="outline" size="sm"
                  className="h-7 text-xs gap-1.5 text-green-700 border-green-300 hover:bg-green-50 dark:bg-transparent"
                  disabled={doctor?.onlineStatus === "online" || updatingStatus === "online"}
                  onClick={() => handleStatusChange("online")}
                >
                  <Play className="h-3 w-3" /> Start Live
                </Button>
                <Button
                  variant="outline" size="sm"
                  className="h-7 text-xs gap-1.5 text-gray-600 border-gray-300 hover:bg-gray-50 dark:bg-transparent"
                  disabled={doctor?.onlineStatus === "offline" || updatingStatus === "offline"}
                  onClick={() => handleStatusChange("offline")}
                >
                  <Square className="h-3 w-3" /> End Day
                </Button>
                {breakEndTime ? (
                  <>
                    <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50 gap-1 text-xs">
                      <Timer className="h-3 w-3" />
                      On Break — {breakMinLeft} min left
                    </Badge>
                    <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-muted-foreground" onClick={endBreak}>
                      <Square className="h-3 w-3" /> End Break
                    </Button>
                  </>
                ) : (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50 dark:bg-transparent">
                        <Coffee className="h-3 w-3" /> Take Break
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuLabel className="text-xs">Break Duration</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {[5, 10, 20, 30, 60].map(m => (
                        <DropdownMenuItem key={m} className="text-sm gap-2" onClick={() => handleBreak(m)}>
                          <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                          {m < 60 ? `${m} minutes` : "1 hour"}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5 ml-auto text-primary border-primary/40 hover:bg-primary/5" asChild>
                  <Link href="/doctor/queue"><Play className="h-3 w-3" /> Start Live Queue</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map(stat => (
            <Card key={stat.title}>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">{stat.title}</p>
                    <p className="text-2xl font-bold mt-1">{stat.value}</p>
                  </div>
                  <div className={`p-3 rounded-full ${stat.bg}`}>
                    <stat.icon className={`h-5 w-5 ${stat.color}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Today's Appointments</CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/doctor/appointments">View all <ChevronRight className="ml-1 h-3 w-3" /></Link>
              </Button>
            </CardHeader>
            <CardContent>
              {todayAppointments.length === 0 ? (
                <p className="text-center text-muted-foreground py-6 text-sm">No appointments for today</p>
              ) : (
                <div className="space-y-2">
                  {todayAppointments.slice(0, 5).map(appt => (
                    <div key={appt.id} className="flex items-center justify-between p-3 bg-muted/40 rounded-lg">
                      <div>
                        <p className="font-medium text-sm">{appt.patientName}</p>
                        <p className="text-xs text-muted-foreground">{appt.patientPhone} · #{appt.serialNo}</p>
                      </div>
                      <Badge variant={appt.status === "confirmed" ? "default" : "secondary"}>{appt.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Live Queue</CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/doctor/queue">Manage <ChevronRight className="ml-1 h-3 w-3" /></Link>
              </Button>
            </CardHeader>
            <CardContent>
              {allQueueEntries.length === 0 ? (
                <p className="text-center text-muted-foreground py-6 text-sm">Queue is empty today</p>
              ) : (
                <div className="space-y-2">
                  {allQueueEntries.slice(0, 5).map(entry => (
                    <div key={entry.id} className="flex items-center justify-between p-3 bg-muted/40 rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                          entry.status === "serving" ? "bg-green-100 text-green-700" :
                          entry.status === "waiting" ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-500"
                        }`}>
                          {entry.serialNo}
                        </div>
                        <div>
                          <p className="font-medium text-sm">{entry.patientName}</p>
                          <p className="text-xs text-muted-foreground">{entry.patientPhone}</p>
                        </div>
                      </div>
                      <Badge variant={entry.status === "serving" ? "default" : "outline"}>{entry.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {doctor && (
          <Card>
            <CardHeader><CardTitle className="text-base">My Profile Summary</CardTitle></CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div><p className="text-muted-foreground">BMDC No.</p><p className="font-medium">{doctor.bmdcNumber || "—"}</p></div>
                <div><p className="text-muted-foreground">Department</p><p className="font-medium">{doctor.departmentName || "—"}</p></div>
                <div><p className="text-muted-foreground">Chamber</p><p className="font-medium truncate">{doctor.chamberAddress || "—"}</p></div>
                <div><p className="text-muted-foreground">Visiting Hours</p><p className="font-medium">{doctor.visitingTime || "—"}</p></div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Subscription expiring-soon banner */}
        {subscription && subscription.status === "active" && subscription.endDate && (() => {
          const daysLeft = Math.ceil((new Date(subscription.endDate).getTime() - Date.now()) / 86400000);
          if (daysLeft <= 30 && daysLeft > 0) {
            return (
              <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/30">
                <CardContent className="p-4 flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-sm text-amber-800 dark:text-amber-300">
                      Subscription Expiring Soon
                    </p>
                    <p className="text-sm text-amber-700 dark:text-amber-400 mt-0.5">
                      Your subscription expires in <span className="font-bold">{daysLeft} day{daysLeft !== 1 ? "s" : ""}</span> (on {subscription.endDate}). Please contact the admin to renew before it expires.
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          }
          return null;
        })()}

        {/* Subscription Status Card */}
        {subscription && (
          <Card className={
            subscription.status === "active" ? "border-green-200 bg-green-50/50 dark:bg-green-950/20" :
            subscription.status === "expired" ? "border-destructive/30 bg-destructive/5" :
            subscription.paymentStatus === "free" ? "border-primary/20" :
            "border-amber-200 bg-amber-50/50 dark:bg-amber-950/20"
          }>
            <CardContent className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  {subscription.status === "expired" ? (
                    <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  ) : (
                    <CreditCard className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold text-sm mb-1">Subscription Status</p>
                    <div className="flex flex-wrap gap-2 items-center">
                      <Badge variant={
                        subscription.paymentStatus === "paid" ? "default" :
                        subscription.paymentStatus === "free" ? "outline" :
                        subscription.paymentStatus === "expired" ? "destructive" : "secondary"
                      }>
                        {subscription.paymentStatus}
                      </Badge>
                      <Badge variant={
                        subscription.status === "active" ? "default" :
                        subscription.status === "expired" ? "destructive" : "secondary"
                      }>
                        {subscription.status}
                      </Badge>
                    </div>
                    {subscription.endDate && (
                      <p className="text-xs text-muted-foreground mt-1.5">
                        {subscription.status === "expired" ? "Expired on" : "Valid until"}: <span className="font-medium text-foreground">{subscription.endDate}</span>
                      </p>
                    )}
                    {(subscription.paymentStatus === "unpaid" || subscription.status === "expired") && (
                      <div className="mt-2 space-y-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={paying}
                          onClick={async () => {
                            setPaying(true);
                            try {
                              const res = await payWithSslcommerz.mutateAsync({ data: { months: 1 } });
                              if (res.url) window.location.href = res.url;
                            } catch {
                              toast({ title: "Online payment unavailable", description: "Please contact the admin to renew your subscription.", variant: "destructive" });
                            } finally {
                              setPaying(false);
                            }
                          }}
                        >
                          Pay Online via SSLCommerz
                        </Button>
                        <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                          Or contact the admin to renew your subscription.
                        </p>
                      </div>
                    )}
                    {subscription.months != null && subscription.monthlyFee != null && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Last plan: {subscription.months} month{subscription.months > 1 ? "s" : ""} × ৳{subscription.monthlyFee} = ৳{subscription.fee}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
