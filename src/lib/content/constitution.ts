/**
 * Extracts from the party constitution, as supplied for this site (not yet checked against the official text).
 * Wording must not be paraphrased. Article numbers appear only where the
 * supplied text gave them.
 */
export type ConstitutionSection = { id: string; number?: string; title: string; body?: string; items?: (string | { text: string; sub: string[] })[]; children?: ConstitutionSection[] };

export const CONSTITUTION: ConstitutionSection[] = [
  {
    id: "aims",
    title: "Aims and objectives",
    body: "The aims and objectives of the party shall be:",
    items: [
      "To promote and foster the unity, political stability and national consciousness of the people of Nigeria.",
      "To promote true federalism in the Federal Republic of Nigeria.",
      "To organize Chapters of the Party throughout the Federal Republic of Nigeria and beyond.",
      "To sponsor eligible candidates and canvass for votes for election into all elective offices in all tiers of government.",
      "To consciously pursue the implementation of the policies and programmes of the Party, through those of its members that are appointed or elected into government, legislative houses and Boards throughout the Federation.",
      "To evolve, develop and promote an economic policy direction which guarantees public participation in, and where necessary, control of the major means of production, distribution and exchange.",
      "To protect the interest of farmers, workers, women, youth and persons with Disabilities in Nigeria and to faithfully strive to obtain for them the greatest possible return for their labour and full participation in the Nigerian enterprise.",
      "To promote and uphold the practice of internal democracy at all levels of The Party’s organisation.",
      "To institutionalise, maintain and foster representative democracy, discipline and strict observance of rule of Law in the Federation of Nigeria.",
      "To co-operate with any political or other organisations whose aims and objectives are in harmony with those of the Party and in conformity with the provisions of the Constitution of the Federal Republic of Nigeria.",
      "To actively condemn and resist all forms of oppression and exploitation of Nigerians.",
      "To promote social, political and economic freedoms and the general welfare of the people, with a view to permanently ensuring the establishment of peace, freedom, dignity of labour, equity, fraternity and happiness for all the people of Nigeria.",
      "To foster and defend the freedom of the Press and the fundamental freedoms and human rights of all Nigerians and the people of the world in general.",
      {
        text: "To pursue a dynamic foreign policy aimed at:",
        sub: [
          "Friendly and reciprocal relations with other countries.",
          "Good governance and democratic freedom for people of African descent and all other oppressed peoples throughout the world.",
          "Promotion of cultural values of black peoples all over the world; and",
          "Maintenance of international peace, harmony and cooperation.",
        ],
      },
      "To work consciously to promote the development of science, technology and local expertise.",
      "To do anything ancillary or conducive to the promotion of the aforementioned aims and objectives.",
    ],
  },
  {
    id: "secretariat",
    number: "Article 8",
    title: "Secretariat",
    body: "The Registered office of the Party shall be located in Abuja, the Federal Capital Territory of Nigeria while other offices in the State Capitals, Local Government Areas Headquarters, Wards and other places shall be determined by the APPROPRIATE Executive Committee and approved by the National Executive Committee.",
  },
  {
    id: "membership",
    title: "Membership",
    children: [
      {
        id: "eligibility",
        title: "Eligibility/Registration",
        items: [
          "Membership of the Party shall be open to any citizen of the Federal Republic of Nigeria who has attained the age of 18 years and who accepts the aims and objectives of the Party, provided that such a person is not a member of any other political party or any organisation whose policies and programmes are inconsistent with those of the Party.",
          "Application for membership shall be made to and cleared by the Ward Executives of the Party in the Ward of the Local Government Area where the person was born, resides, works or originates. On-line registration shall also be acceptable provided that it is cleared by the National Working Committee (NWC) of the Party.",
          "Where an application is refused, the applicant may as of right appeal to the Local Government Area Executive Committee of the Party or to the National Secretary or National Chairman, in case of on-line registration.",
          "Upon enrolment, every member shall pay the prescribed fees and shall be issued with a Membership Card and a Dues Card.",
        ],
      },
      {
        id: "obligations",
        number: "9.2",
        title: "Rules and Obligations",
        items: [
          "Members of the Party shall be obliged to affirm the Party’s aims and objectives and conduct themselves in a manner that shall not bring the party to public odium and disrepute. Members of the party shall also observe the rules and regulations embedded in this Constitution.",
          "Members shall pay, as at and when due, all dues and levies as may be prescribed by any organ of the Party authorised so to do.",
          "Members shall participate in the activities of the party e.g. election campaigns, rallies, fund raising, functions, meetings, etc.",
        ],
      },
      {
        id: "rights",
        number: "9.3",
        title: "Rights and Privileges",
        items: [
          "Only fully registered and financially up-to-date members of the Party shall have the right to vote and be voted for into any of the elective positions, subject to the provisions made for such elections pursuant to this Constitution or other Laws or Regulations. Consequently, non financial members shall not enjoy the above rights.",
          "Subject to (i) above, members shall enjoy the privileges of the Party and shall be entitled to be appointed to any committee of the Party on the approval of the Executive Committees of the Party at the various levels.",
        ],
      },
      {
        id: "register",
        title: "Register of Members",
        items: [
          "A Register of members shall be compiled and maintained at the Ward level and be transmitted to the Secretariat of the Party at the Local Government Area, which shall transmit a copy to the State Headquarters, which in turn shall transmit a copy to the National Secretariat. Provided that the Party shall update its membership records every six months and remit updated copies to appropriate Secretariats. Thereafter, it shall be the responsibility of a member to ensure that his or her name is duly entered in the Ward Register.",
          "Where a group or association joins the Party, the Party shall welcome the group or association, but each member of such group or association shall register individually at their respective Wards.",
          "Where eligible persons for membership of the Party numbering THIRTY (30) or more reside in any country outside Nigeria, they may establish a chapter of the party and shall enjoy full benefits of membership.",
          "For the purpose of obtaining the approval of the National Executive Committee, such interested members shall appropriately be registered by the National Secretariat of the Party and proper congress for the election of officers conducted by the National Secretariat.",
          "Township and other Local meetings shall only be recognized by the National Executive Committee approved Diaspora chapter.",
        ],
      },
      {
        id: "cessation",
        title: "Cessation of Membership",
        items: [
          "Membership of the Party shall be terminated by death, resignation, expulsion, procurement of membership of another political Party, accepting political appointment from any political party or opposition Government.",
          "Upon resignation or expulsion, a member shall be legally obliged to return to the Party all its properties in his or her possession.",
        ],
      },
    ],
  },
  {
    id: "organisation",
    title: "Party organisation",
    body: "There shall be seven levels of Party organization, namely;",
    items: ["The Polling Unit", "The Ward", "The Local Government Area/Area Council", "The Senatorial District", "The State", "The Zone", "The National."],
  },
];
