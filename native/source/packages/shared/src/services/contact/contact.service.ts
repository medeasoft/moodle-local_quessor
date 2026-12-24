import { IHttpClient } from "../../api/http-client.interface";
import { ContactMessageDto } from "../../contact";

export class ContactService {
  constructor(private readonly httpClient: IHttpClient) {}

  send(message: ContactMessageDto) {
    return this.httpClient.post<void>("contact", message);
  }
}
