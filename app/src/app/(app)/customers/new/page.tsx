import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { NewCustomerForm } from "./new-customer-form";
import "../customers.css";

export const metadata = { title: "New customer" };

export default function NewCustomerPage() {
  return (
    <div className="crm">
      <Link href="/customers" className="orderBack">
        <ArrowLeft size={16} />
        Customers
      </Link>
      <div className="between heading" style={{ marginBottom: 22 }}>
        <div>
          <h1>New customer</h1>
          <p>Add a buyer to your directory.</p>
        </div>
      </div>
      <NewCustomerForm />
    </div>
  );
}
