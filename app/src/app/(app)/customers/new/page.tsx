import { ArrowLeft } from "lucide-react";
import { NewCustomerForm } from "./new-customer-form";
import "../customers.css";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "New customer" };

export default function NewCustomerPage() {
  return (
    <div className="crm">
      <BackLink href="/customers" className="orderBack">
        <ArrowLeft size={16} />
        Customers
      </BackLink>
      <div className="between heading" style={{ marginBottom: 22 }}>
        <div>
          <h1>New customer</h1>
        </div>
      </div>
      <NewCustomerForm />
    </div>
  );
}
