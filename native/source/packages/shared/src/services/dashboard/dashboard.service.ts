import { IHttpClient, HttpRequestConfig } from "../../api";
import {
  AdminStatsDto,
  InstituteStatsDto,
  MemberStatsDto,
  QueueMonitorSnapshotDto,
  QueueMonitorState
} from "../../dashboard";

export class DashboardService {
  constructor(private readonly httpClient: IHttpClient) {}

  async getAdminStats(config?: HttpRequestConfig) {
    return this.httpClient.get<AdminStatsDto>("/dashboard/admin-stats", config);
  }

  async getQueueMonitor(state: QueueMonitorState, config?: HttpRequestConfig) {
    return this.httpClient.get<QueueMonitorSnapshotDto>(`/dashboard/queue-monitor?state=${state}`, config);
  }

  async getInstituteStats(config?: HttpRequestConfig) {
    return this.httpClient.get<InstituteStatsDto>("/dashboard/institute-stats", config);
  }

  async getMemberStats(config?: HttpRequestConfig) {
    return this.httpClient.get<MemberStatsDto>("/dashboard/member-stats", config);
  }
}
