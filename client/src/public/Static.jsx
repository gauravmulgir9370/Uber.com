import { useTitle } from "./components";

const PAGES = {
  about: ["About NagpurDial", [
    "NagpurDial is a local business directory made only for Nagpur. It helps people find trusted shops, doctors, salons, coaching classes, repair services and more, and helps local businesses get found by customers searching right now.",
    "Every business is checked by our team before it appears in search. Customers can read real reviews, call or WhatsApp a business in one tap, and send an enquiry for free. Business owners can list their shop for free, answer enquiries and see how many people viewed them.",
    "NagpurDial is built and operated with PSK Technologies Pvt. Ltd., Nagpur."]],
  contact: ["Contact us", [
    "PSK Technologies Pvt. Ltd., Lower Ground, Fortune Mall, Besides Maharashtra Bank, Sitabuldi, Nagpur.",
    "Phone: 0 99752 88300 (office). Email: hr@pskitservices.com. Website: www.pskitservices.com.",
    "To report a wrong listing or a fake review, write to us with the business name and what is wrong."]],
  privacy: ["Privacy policy", [
    "We collect only what is needed to run the directory: your name, email and mobile number when you sign up, the enquiries and reviews you send, and the businesses you save. Business owners also upload documents so we can verify their business.",
    "Verification documents are kept private and can be opened only by our administrators. A business's phone number is shown only when a visitor asks for it. We do not sell your personal information.",
    "Your name is shown on a review only as a first name and a last initial. Enquiries are shared only with the business you sent them to.",
    "This text is a starting point written for the project. Have it reviewed against the Digital Personal Data Protection Act, 2023 before launch."]],
  terms: ["Terms of use", [
    "NagpurDial lists businesses for information only. We check listings before they appear, but we do not guarantee any business's quality, prices or availability. Please use your own judgement before paying or visiting.",
    "Reviews must be honest and about a real experience. Abusive, fake or paid reviews are removed. Businesses must give correct details and must not copy another business's identity.",
    "We may refuse, suspend or remove any listing or account that breaks these terms.",
    "This text is a starting point written for the project. Have it reviewed by a lawyer before launch."]],
};

export default function Static({ page }) {
  const [title, paras] = PAGES[page];
  useTitle(title);
  return <div className="pb-wrap pb-pad pb-prose"><h1>{title}</h1>{paras.map((p, i) => <p key={i}>{p}</p>)}</div>;
}
